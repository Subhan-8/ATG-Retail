import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const orderRef = formData.get('orderRef') as string || 'order';

    if (!file) {
      return NextResponse.json({ error: 'No receipt file provided' }, { status: 400 });
    }

    // Max 15MB limit
    if (file.size > 15 * 1024 * 1024) {
      return NextResponse.json({ error: 'Receipt file exceeds 15MB limit' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();

    // Ensure bucket exists
    try {
      const { data: buckets } = await supabase.storage.listBuckets();
      const hasBucket = buckets?.some((b) => b.name === 'order-receipts');
      if (!hasBucket) {
        await supabase.storage.createBucket('order-receipts', { public: true });
      }
    } catch (bErr) {
      console.warn('[UPLOAD-RECEIPT] Bucket check warning:', bErr);
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    // Clean file extension
    const originalName = file.name || 'receipt.jpg';
    const extMatch = originalName.match(/\.([a-zA-Z0-9]+)$/);
    const ext = extMatch ? extMatch[1].toLowerCase() : 'jpg';

    // Unique filename
    const cleanRef = orderRef.replace(/[^a-zA-Z0-9_-]/g, '');
    const filename = `receipt_${cleanRef}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${ext}`;

    const contentType = file.type || (ext === 'png' ? 'image/png' : ext === 'pdf' ? 'application/pdf' : 'image/jpeg');

    const { data: uploadData, error: uploadError } = await supabase.storage
      .from('order-receipts')
      .upload(filename, buffer, {
        contentType,
        cacheControl: '3600',
        upsert: true,
      });

    if (uploadError) {
      console.error('[UPLOAD-RECEIPT] Supabase upload failed:', uploadError);
      return NextResponse.json({ error: `Upload failed: ${uploadError.message}` }, { status: 500 });
    }

    const { data: urlData } = supabase.storage
      .from('order-receipts')
      .getPublicUrl(filename);

    const publicUrl = urlData?.publicUrl || '';

    return NextResponse.json({
      success: true,
      url: publicUrl,
      filename,
      size: file.size,
    });
  } catch (err: any) {
    console.error('[UPLOAD-RECEIPT] Exception:', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}
