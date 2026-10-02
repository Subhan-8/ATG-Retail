const { exec } = require('child_process');
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

module.exports = function registerPrinterHandlers(ipcMain) {
  // Printer Handlers
  
  ipcMain.handle('get-printers', async (event) => {
    // Try Electron's native API first
    try {
      const printers = await event.sender.getPrintersAsync();
      if (printers && printers.length > 0) return printers;
    } catch (e) {
      console.warn('[GET-PRINTERS] Electron native API failed, trying WMI fallback:', e.message);
    }
  
    // Fallback: WMI query — works on Windows 7 and all later versions
    const { exec } = require('child_process');
    return new Promise((resolve) => {
      const cmd = `powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "Get-WmiObject Win32_Printer | Select-Object Name,Default | ConvertTo-Json"`;
      exec(cmd, { windowsHide: true }, (err, stdout) => {
        if (err) {
          console.error('[GET-PRINTERS] WMI fallback also failed:', err.message);
          resolve([]);
          return;
        }
        try {
          let parsed = JSON.parse(stdout.trim());
          // PowerShell returns a single object (not array) when there's only one printer
          if (!Array.isArray(parsed)) parsed = [parsed];
          const list = parsed.map(p => ({
            name: p.Name,
            displayName: p.Name,
            isDefault: !!p.Default
          }));
          resolve(list);
        } catch {
          console.error('[GET-PRINTERS] Could not parse WMI output');
          resolve([]);
        }
      });
    });
  });
  
  ipcMain.handle('print-raw', async (event, { printerName, data }) => {
    const { exec } = require('child_process');
    try {
      const tempDir = app.getPath('temp');
      const stamp = Date.now();
      const tempPath = path.join(tempDir, `label_${stamp}.prn`);
      const scriptPath = path.join(tempDir, `print_${stamp}.ps1`);
  
      // Write the raw TSPL bytes to a temp file. TSPL is ASCII so utf8 is fine;
      // the spooler sends these bytes through untouched (RAW datatype).
      fs.writeFileSync(tempPath, data);
  
      // PowerShell script that uses the winspool.drv RAW API to send bytes to
      // any locally-installed printer by its DISPLAY NAME (exactly as Electron's
      // getPrintersAsync returns it). This works regardless of whether the
      // printer is shared, and handles names with spaces/special chars.
      //
      // If the C# Add-Type compilation fails (e.g. older .NET, restricted env),
      // it falls back to resolving the printer's port via WMI (Win32_Printer),
      // which works on Windows 7 / PowerShell 2.0+ and all later versions.
      const psEsc = (s) => String(s).replace(/'/g, "''"); // escape for PS single-quoted string
      const psScript = `$ErrorActionPreference = 'Stop'
  $printerName = '${psEsc(printerName)}'
  $filePath = '${psEsc(tempPath)}'
  
  # ---- Attempt 1: winspool.drv RAW API (most reliable) ----
  $winspoolOk = $false
  if ($PSVersionTable.PSVersion.Major -ge 3) {
    try {
      Add-Type @'
  using System;
  using System.IO;
  using System.Runtime.InteropServices;
  public class RawPrinterHelper {
      [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
      public struct DOCINFO1 {
          public string pDocName;
          public string pOutputFile;
          public string pDataType;
      }
      [DllImport("winspool.Drv", EntryPoint="OpenPrinterW", SetLastError=true, CharSet=CharSet.Unicode, ExactSpelling=true)]
      public static extern bool OpenPrinter(string szPrinter, out IntPtr hPrinter, IntPtr pd);
      [DllImport("winspool.Drv", EntryPoint="ClosePrinter", SetLastError=true, ExactSpelling=true)]
      public static extern bool ClosePrinter(IntPtr hPrinter);
      [DllImport("winspool.Drv", EntryPoint="StartDocPrinterW", SetLastError=true, CharSet=CharSet.Unicode, ExactSpelling=true)]
      public static extern bool StartDocPrinter(IntPtr hPrinter, Int32 level, ref DOCINFO1 di);
      [DllImport("winspool.Drv", EntryPoint="EndDocPrinter", SetLastError=true, ExactSpelling=true)]
      public static extern bool EndDocPrinter(IntPtr hPrinter);
      [DllImport("winspool.Drv", EntryPoint="StartPagePrinter", SetLastError=true, ExactSpelling=true)]
      public static extern bool StartPagePrinter(IntPtr hPrinter);
      [DllImport("winspool.Drv", EntryPoint="EndPagePrinter", SetLastError=true, ExactSpelling=true)]
      public static extern bool EndPagePrinter(IntPtr hPrinter);
      [DllImport("winspool.Drv", EntryPoint="WritePrinter", SetLastError=true, ExactSpelling=true)]
      public static extern bool WritePrinter(IntPtr hPrinter, IntPtr pBytes, Int32 dwCount, out Int32 dwWritten);
  
      public static void SendBytesToPrinter(string szPrinterName, byte[] bytes) {
          IntPtr hPrinter;
          DOCINFO1 di = new DOCINFO1();
          di.pDocName = "ATG Label";
          di.pDataType = "RAW";
          if (!OpenPrinter(szPrinterName, out hPrinter, IntPtr.Zero))
              throw new Exception("OpenPrinter failed (Win32 error " + Marshal.GetLastWin32Error() + "). Printer not found: " + szPrinterName);
          try {
              if (!StartDocPrinter(hPrinter, 1, ref di)) throw new Exception("StartDocPrinter failed (" + Marshal.GetLastWin32Error() + ")");
              try {
                  if (!StartPagePrinter(hPrinter)) throw new Exception("StartPagePrinter failed (" + Marshal.GetLastWin32Error() + ")");
                  IntPtr p = Marshal.AllocCoTaskMem(bytes.Length);
                  Marshal.Copy(bytes, 0, p, bytes.Length);
                  int written;
                  bool ok = WritePrinter(hPrinter, p, bytes.Length, out written);
                  Marshal.FreeCoTaskMem(p);
                  EndPagePrinter(hPrinter);
                  if (!ok) throw new Exception("WritePrinter failed (" + Marshal.GetLastWin32Error() + ")");
              } finally { EndDocPrinter(hPrinter); }
          } finally { ClosePrinter(hPrinter); }
      }
  }
  '@
      $bytes = [System.IO.File]::ReadAllBytes($filePath)
      [RawPrinterHelper]::SendBytesToPrinter($printerName, $bytes)
      $winspoolOk = $true
      Write-Output 'PRINT_OK'
    } catch {
      Write-Output ('WINSPOOL_ERR: ' + $_.Exception.Message)
    }
  }
  
  # ---- Attempt 2: Resolve printer port via WMI (Win7+ compatible) ----
  if (-not $winspoolOk) {
    try {
      # Get-WmiObject works on Windows 7 (PowerShell 2.0+), unlike Get-Printer (Win8+)
      $wmiPrinter = Get-WmiObject Win32_Printer -Filter "Name='$($printerName -replace "'","''")'" -ErrorAction Stop
      if (-not $wmiPrinter) {
        # Try case-insensitive partial match as a fallback
        $wmiPrinter = Get-WmiObject Win32_Printer | Where-Object { $_.Name -eq $printerName } | Select-Object -First 1
      }
      if ($wmiPrinter -and $wmiPrinter.PortName) {
        $port = $wmiPrinter.PortName
        # Check if port is a file-system path (e.g., USB001:, LPT1:, COM1:)
        Copy-Item -Path $filePath -Destination $port -Force -ErrorAction Stop
        Write-Output 'PRINT_OK'
      } else {
        Write-Output 'PORT_ERR: Could not resolve printer port via WMI'
      }
    } catch {
      Write-Output ('PORT_ERR: ' + $_.Exception.Message)
    }
  }
  `;
      fs.writeFileSync(scriptPath, psScript, 'utf8');
  
      const cleanup = () => {
        setTimeout(() => {
          try { if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath); } catch { }
          try { if (fs.existsSync(scriptPath)) fs.unlinkSync(scriptPath); } catch { }
        }, 5000);
      };
  
      const command = `powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "${scriptPath}"`;
      console.log(`[PRINT-RAW] Sending raw to "${printerName}" via spooler API`);
  
      return await new Promise((resolve) => {
        // 15 second timeout to prevent hanging indefinitely
        exec(command, { windowsHide: true, timeout: 15000 }, (error, stdout, stderr) => {
          const out = (stdout || '').trim();
          console.log('[PRINT-RAW] Result:', out, '| Stderr:', stderr, '| Error:', error && error.message);
  
          if (out.includes('PRINT_OK')) {
            cleanup();
            resolve({ success: true });
            return;
          }
  
          // Check if it timed out
          let timeoutMsg = '';
          if (error && error.killed) {
            timeoutMsg = ' (Timed out while communicating with the printer)';
            console.error('[PRINT-RAW] Process killed due to timeout (Attempt 1 & 2)');
          }
  
          // Both winspool and port-based approaches failed — try legacy share path
          // as a last resort (only works if printer is shared).
          const computerName = process.env.COMPUTERNAME || 'localhost';
          let dest = printerName;
          if (!printerName.startsWith('\\\\') && !printerName.includes(':')) {
            dest = `\\\\${computerName}\\${printerName}`;
          }
          const fallbackCmd = `print /d:"${dest}" "${tempPath}"`;
          console.log(`[PRINT-RAW] Primary methods failed${timeoutMsg}, trying share fallback: ${fallbackCmd}`);
  
          // 10 second timeout for fallback
          exec(fallbackCmd, { windowsHide: true, timeout: 10000 }, (err2, out2) => {
            cleanup();
            if (!err2 && !(out2 && out2.includes('Unable to initialize'))) {
              resolve({ success: true, message: out2 });
            } else {
              if (err2 && err2.killed) {
                timeoutMsg = ' (Timed out on share fallback)';
              }
              // Collect all error details for a helpful message
              const winspoolErr = out.match(/WINSPOOL_ERR:\s*(.*)/)?.[1] || '';
              const portErr = out.match(/PORT_ERR:\s*(.*)/)?.[1] || '';
              const detail = winspoolErr || portErr || (error && error.message) || stderr || 'Unknown error';
              resolve({
                success: false,
                error: `Could not print to "${printerName}".\n\n${detail}${timeoutMsg}\n\nCheck that the printer is powered on, has labels loaded, and is not in an error/paused state in Windows.`
              });
            }
          });
        });
      });
    } catch (err) {
      console.error('Print Raw Error:', err);
      return { success: false, error: err.message };
    }
  });
  
  
  
};
