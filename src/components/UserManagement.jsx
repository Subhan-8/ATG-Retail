import React, { useState, useEffect } from 'react';
import './UserManagement.css';
import FaceScanner from './FaceScanner';

const { ipcRenderer } = window.require('electron');

const AVAILABLE_PERMISSIONS = [
    { id: 'view_stock', label: 'View Stock Inventory' },
    { id: 'view_products', label: 'View Product List' },
    { id: 'view_print_preview', label: 'View Print Preview' },
    { id: 'manage_products', label: 'Manage Products (Add/Edit)' },
    { id: 'view_purchases', label: 'View Purchases' },
    { id: 'manage_purchases', label: 'Manage Purchases (Add/Edit)' },
    { id: 'view_sales', label: 'View Sales History' },
    { id: 'manage_web_orders', label: 'Web Orders (Confirm / Cancel)' },
    { id: 'create_sale', label: 'Create New Sale' },
    { id: 'modify_sale_rate', label: 'Modify Sale Rate' },
    { id: 'view_purchase_rate', label: 'View Purchase Rate' },
    { id: 'manage_sales_returns', label: 'Manage Sales Returns' },
    { id: 'manage_purchase_returns', label: 'Manage Purchase Returns' },
    { id: 'manage_users', label: 'Manage Users (Admin)' },
    { id: 'print_barcodes', label: 'Print Barcodes' },
    { id: 'email_settings', label: 'Email Settings' },
    { id: 'view_reports', label: 'View Reports' },
    { id: 'delete_records', label: 'Delete Records' },
    { id: 'apply_discount_misc', label: 'Apply Discount & Misc Charges' },
    { id: 'use_whatsapp', label: 'Use WhatsApp Integration' },
    { id: 'cash_received_only', label: 'Only Allow Cash Received in Payment' }
];

function UserManagement({ currentUser }) {
    const [users, setUsers] = useState([]);
    const [isLoading, setIsLoading] = useState(false);
    const [showForm, setShowForm] = useState(false);
    const [editingUser, setEditingUser] = useState(null);
    const [message, setMessage] = useState('');
    const [enrollingFaceUser, setEnrollingFaceUser] = useState(null);
    const [faceError, setFaceError] = useState('');

    const isAdmin = currentUser?.role === 'admin';

    // Form State
    const [formData, setFormData] = useState({
        username: '',
        password: '',
        role: 'user',
        permissions: [],
        twoFactorEnabled: false,
        twoFactorEmail: '',
        twoFactorPhone: ''
    });

    useEffect(() => {
        loadUsers();
    }, []);

    const loadUsers = async () => {
        setIsLoading(true);
        try {
            const result = await ipcRenderer.invoke('get-users');
            setUsers(result || []);
        } catch (error) {
            console.error('Error loading users:', error);
            setMessage({ type: 'error', text: 'Failed to load users' });
        } finally {
            setIsLoading(false);
        }
    };

    const handleInputChange = (e) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handlePermissionToggle = (permId) => {
        setFormData(prev => {
            const currentPerms = prev.permissions || [];
            if (currentPerms.includes(permId)) {
                return { ...prev, permissions: currentPerms.filter(p => p !== permId) };
            } else {
                return { ...prev, permissions: [...currentPerms, permId] };
            }
        });
    };

    const handleSelectAllPermissions = () => {
        setFormData(prev => ({
            ...prev,
            permissions: AVAILABLE_PERMISSIONS.map(p => p.id)
        }));
    };

    const handleDeselectAllPermissions = () => {
        setFormData(prev => ({
            ...prev,
            permissions: []
        }));
    };

    const resetForm = () => {
        setFormData({
            username: '',
            password: '',
            role: 'user',
            permissions: [],
            twoFactorEnabled: false,
            twoFactorEmail: '',
            twoFactorPhone: ''
        });
        setEditingUser(null);
        setShowForm(false);
        setMessage('');
    };

    const handleEditClick = (user) => {
        setEditingUser(user);
        // Normalize the legacy combined 'manage_returns' into the two split
        // permissions so the form reflects (and re-saves) the new granular ones.
        let perms = [...(user.permissions || [])];
        if (perms.includes('manage_returns')) {
            perms = perms.filter(p => p !== 'manage_returns');
            if (!perms.includes('manage_sales_returns')) perms.push('manage_sales_returns');
            if (!perms.includes('manage_purchase_returns')) perms.push('manage_purchase_returns');
        }
        setFormData({
            username: user.username,
            password: '', // Don't show password
            role: user.role,
            permissions: perms,
            twoFactorEnabled: !!user.two_factor_enabled,
            twoFactorEmail: user.two_factor_email || '',
            twoFactorPhone: user.two_factor_phone || ''
        });
        setShowForm(true);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const handleDeleteClick = async (userId) => {
        if (userId === currentUser.id) {
            alert("You cannot delete yourself!");
            return;
        }

        if (window.confirm('Are you sure you want to delete this user?')) {
            try {
                const result = await ipcRenderer.invoke('delete-user', userId);
                if (result.success) {
                    setMessage({ type: 'success', text: 'User deleted successfully' });
                    loadUsers();
                } else {
                    setMessage({ type: 'error', text: result.error || 'Failed to delete user' });
                }
            } catch (error) {
                console.error('Error deleting user:', error);
                setMessage({ type: 'error', text: 'Error deleting user' });
            }
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        if (!formData.username) {
            setMessage({ type: 'error', text: 'Username is required' });
            return;
        }

        if (!editingUser && !formData.password) {
            setMessage({ type: 'error', text: 'Password is required for new users' });
            return;
        }

        if (formData.twoFactorEnabled && !formData.twoFactorEmail.trim() && !formData.twoFactorPhone.trim()) {
            setMessage({ type: 'error', text: 'Enter an email and/or WhatsApp number for 2FA' });
            return;
        }

        // Auto-assign all permissions if admin
        let submitData = { ...formData };
        if (submitData.role === 'admin') {
            submitData.permissions = ['all'];
        }

        try {
            let result;
            if (editingUser) {
                result = await ipcRenderer.invoke('update-user', {
                    id: editingUser.id,
                    ...submitData
                });
            } else {
                result = await ipcRenderer.invoke('register', submitData);
            }

            if (result.success) {
                setMessage({ type: 'success', text: editingUser ? 'User updated successfully' : 'User created successfully' });
                loadUsers();
                resetForm();
            } else {
                setMessage({ type: 'error', text: result.error || 'Operation failed' });
            }
        } catch (error) {
            console.error('Error saving user:', error);
            setMessage({ type: 'error', text: 'An unexpected error occurred' });
        }
    };

    const handleEnrollFaceComplete = async (descriptors) => {
        if (!enrollingFaceUser) return;
        setFaceError('');
        try {
            const result = await ipcRenderer.invoke('enroll-face', {
                userId: enrollingFaceUser.id,
                descriptors,
                actorUserId: currentUser?.id,
            });
            if (result.success) {
                setMessage({
                    type: 'success',
                    text: `Face scan enrolled for "${enrollingFaceUser.username}" (${result.sampleCount} samples saved).`
                });
                setEnrollingFaceUser(null);
                await loadUsers();
                if (editingUser && editingUser.id === enrollingFaceUser.id) {
                    setEditingUser(prev => prev ? { ...prev, face_enabled: 1, face_updated_at: result.updatedAt } : prev);
                }
            } else {
                setFaceError(result.error || 'Failed to save face scan.');
            }
        } catch (error) {
            console.error('Error enrolling face:', error);
            setFaceError('Error saving face scan: ' + (error.message || error));
        }
    };

    const handleFaceRequired = async (required) => {
        const result = await ipcRenderer.invoke('set-face-required', { userId: editingUser.id, required, actorUserId: currentUser.id });
        if (result.success) {
            setEditingUser(prev => prev ? { ...prev, face_required: required ? 1 : 0 } : prev);
            setMessage({ type: 'success', text: required ? 'Face is now required after the password.' : 'Face is no longer required.' });
            loadUsers();
        } else {
            setMessage({ type: 'error', text: result.error });
        }
    };

    const handleRemoveFace = async (user) => {
        if (!window.confirm(`Remove Face Login scan for "${user.username}"?`)) return;
        try {
            const result = await ipcRenderer.invoke('remove-face', {
                userId: user.id,
                actorUserId: currentUser?.id,
            });
            if (result.success) {
                setMessage({ type: 'success', text: `Face scan removed for "${user.username}".` });
                await loadUsers();
                if (editingUser && editingUser.id === user.id) {
                    setEditingUser(prev => prev ? { ...prev, face_enabled: 0, face_required: 0, face_updated_at: null } : prev);
                }
            } else {
                setMessage({ type: 'error', text: result.error || 'Failed to remove face scan.' });
            }
        } catch (error) {
            console.error('Error removing face:', error);
            setMessage({ type: 'error', text: 'Error removing face scan.' });
        }
    };

    return (
        <div className="user-management-container">
            <div className="user-management-header">
                <h2>👥 User Management</h2>
                {!showForm && (
                    <button className="btn-add-user" onClick={() => setShowForm(true)}>
                        <span>➕</span> Add New User
                    </button>
                )}
            </div>

            {message && (
                <div className={`message ${message.type}`}>
                    {message.text}
                </div>
            )}

            {showForm && (
                <div className="user-form-card">
                    <h3>{editingUser ? 'Edit User' : 'Create New User'}</h3>
                    <form onSubmit={handleSubmit}>
                        <div className="form-row">
                            <div className="form-group">
                                <label>Username</label>
                                <input
                                    type="text"
                                    name="username"
                                    value={formData.username}
                                    onChange={handleInputChange}
                                    placeholder="Enter username"
                                    className="form-input"
                                />
                            </div>
                            <div className="form-group">
                                <label>Password {editingUser && '(Leave blank to keep current)'}</label>
                                <input
                                    type="password"
                                    name="password"
                                    value={formData.password}
                                    onChange={handleInputChange}
                                    placeholder={editingUser ? "Enter new password" : "Enter password"}
                                    className="form-input"
                                />
                            </div>
                            <div className="form-group">
                                <label>Role</label>
                                <select
                                    name="role"
                                    value={formData.role}
                                    onChange={handleInputChange}
                                    className="form-input"
                                >
                                    <option value="user">User</option>
                                    <option value="admin">Admin</option>
                                </select>
                            </div>
                        </div>

                        {formData.role !== 'admin' && (
                            <div className="shop-permissions-section">
                                <h4>Permissions</h4>
                                <div className="permissions-actions" style={{ marginBottom: '10px' }}>
                                    <button type="button" onClick={handleSelectAllPermissions} style={{ marginRight: '10px', fontSize: '12px', cursor: 'pointer' }}>Select All</button>
                                    <button type="button" onClick={handleDeselectAllPermissions} style={{ fontSize: '12px', cursor: 'pointer' }}>Deselect All</button>
                                </div>
                                <div className="permissions-grid">
                                    {AVAILABLE_PERMISSIONS.map(perm => (
                                        <label key={perm.id} className="permission-checkbox">
                                            <input
                                                type="checkbox"
                                                checked={formData.permissions.includes(perm.id)}
                                                onChange={() => handlePermissionToggle(perm.id)}
                                            />
                                            <span>{perm.label}</span>
                                        </label>
                                    ))}
                                </div>
                            </div>
                        )}

                        <div className="shop-permissions-section">
                            <h4>Two-Step Login (2FA)</h4>
                            <label className="permission-checkbox" style={{ marginBottom: '10px' }}>
                                <input
                                    type="checkbox"
                                    checked={formData.twoFactorEnabled}
                                    onChange={(e) => setFormData(prev => ({ ...prev, twoFactorEnabled: e.target.checked }))}
                                />
                                <span>Require a verification code at login</span>
                            </label>

                            {formData.twoFactorEnabled && (
                                <>
                                    <p style={{ fontSize: '12px', opacity: 0.75, margin: '0 0 10px' }}>
                                        The code is sent to every field you fill in. Leave a field blank to skip that channel.
                                    </p>
                                    <div className="form-row">
                                        <div className="form-group">
                                            <label>Email address</label>
                                            <input
                                                type="text"
                                                name="twoFactorEmail"
                                                value={formData.twoFactorEmail}
                                                onChange={handleInputChange}
                                                placeholder="e.g. user@example.com"
                                                className="form-input"
                                            />
                                        </div>
                                        <div className="form-group">
                                            <label>WhatsApp number</label>
                                            <input
                                                type="text"
                                                name="twoFactorPhone"
                                                value={formData.twoFactorPhone}
                                                onChange={handleInputChange}
                                                placeholder="e.g. 03001234567"
                                                className="form-input"
                                            />
                                        </div>
                                    </div>
                                </>
                            )}
                        </div>

                        {editingUser && isAdmin && (
                            <div className="shop-permissions-section">
                                <h4>Facial Recognition Login</h4>
                                <p style={{ fontSize: '12px', opacity: 0.75, margin: '0 0 10px' }}>
                                    {editingUser.face_enabled
                                        ? `Enrolled${editingUser.face_updated_at ? ` (${new Date(editingUser.face_updated_at).toLocaleDateString()})` : ''}. Uses a blink check against photos.`
                                        : 'Not enrolled yet. Only administrators can enroll or remove face scans.'}
                                </p>
                                <label style={{ display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '10px' }}>
                                    <input
                                        type="checkbox"
                                        checked={!!editingUser.face_required}
                                        disabled={!editingUser.face_enabled}
                                        onChange={(e) => handleFaceRequired(e.target.checked)}
                                    />
                                    Require face after entering password
                                </label>
                                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                                    <button
                                        type="button"
                                        className="btn-add-user"
                                        style={{ padding: '8px 14px', fontSize: '13px' }}
                                        onClick={() => {
                                            setFaceError('');
                                            setEnrollingFaceUser(editingUser);
                                        }}
                                    >
                                        {editingUser.face_enabled ? '🔄 Re-scan Face' : '📷 Enroll Face Scan'}
                                    </button>
                                    {editingUser.face_enabled ? (
                                        <button
                                            type="button"
                                            className="btn-cancel"
                                            style={{ padding: '8px 14px', fontSize: '13px', color: '#d9214e', borderColor: '#fcd9e2' }}
                                            onClick={() => handleRemoveFace(editingUser)}
                                        >
                                            Remove Face
                                        </button>
                                    ) : null}
                                </div>
                            </div>
                        )}

                        <div className="form-actions">
                            <button type="button" className="btn-cancel" onClick={resetForm}>
                                Cancel
                            </button>
                            <button type="submit" className="btn-save">
                                {editingUser ? 'Update User' : 'Create User'}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {enrollingFaceUser && (
                <div className="face-modal-backdrop">
                    <div className="face-modal-card">
                        <FaceScanner
                            mode="enroll"
                            targetLabel={enrollingFaceUser.username}
                            externalError={faceError}
                            onCaptureComplete={handleEnrollFaceComplete}
                            onCancel={() => {
                                setEnrollingFaceUser(null);
                                setFaceError('');
                            }}
                        />
                    </div>
                </div>
            )}

            <div className="users-table-container">
                <table className="users-table">
                    <thead>
                        <tr>
                            <th>ID</th>
                            <th>Username</th>
                            <th>Role</th>
                            <th>2FA</th>
                            <th>Face ID</th>
                            <th>Permissions</th>
                            <th>Created At</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {users.map(user => (
                            <tr key={user.id}>
                                <td>{user.id}</td>
                                <td>{user.username}</td>
                                <td>
                                    <span className={`role-badge ${user.role}`}>
                                        {user.role}
                                    </span>
                                </td>
                                <td>
                                    {user.two_factor_enabled ? (
                                        <div className="permissions-tags">
                                            {user.two_factor_email && (
                                                <span className="perm-tag" title={user.two_factor_email}>✉️ Email</span>
                                            )}
                                            {user.two_factor_phone && (
                                                <span className="perm-tag" title={user.two_factor_phone}>📱 WhatsApp</span>
                                            )}
                                            {!user.two_factor_email && !user.two_factor_phone && (
                                                <span className="perm-tag">On</span>
                                            )}
                                        </div>
                                    ) : (
                                        <span className="perm-tag" style={{ opacity: 0.5 }}>Off</span>
                                    )}
                                </td>
                                <td>
                                    {user.face_enabled ? (
                                        <span className="perm-tag" style={{ background: '#e8fff3', color: '#0f766e' }}>
                                            ✅ Enrolled
                                        </span>
                                    ) : (
                                        <span className="perm-tag" style={{ opacity: 0.5 }}>Off</span>
                                    )}
                                </td>
                                <td>
                                    <div className="permissions-tags">
                                        {user.role === 'admin' ? (
                                            <span className="perm-tag">ALL ACCESS</span>
                                        ) : user.permissions && user.permissions.length > 0 ? (
                                            user.permissions.length > 3 ? (
                                                <>
                                                    {user.permissions.slice(0, 3).map(p => (
                                                        <span key={p} className="perm-tag">{p}</span>
                                                    ))}
                                                    <span className="perm-tag">+{user.permissions.length - 3} more</span>
                                                </>
                                            ) : (
                                                user.permissions.map(p => (
                                                    <span key={p} className="perm-tag">{p}</span>
                                                ))
                                            )
                                        ) : (
                                            <span className="perm-tag" style={{ opacity: 0.5 }}>None</span>
                                        )}
                                    </div>
                                </td>
                                <td>{new Date(user.created_at).toLocaleDateString()}</td>
                                <td>
                                    <div className="action-buttons">
                                        <button
                                            className="btn-edit"
                                            onClick={() => handleEditClick(user)}
                                            title="Edit"
                                        >
                                            ✏️
                                        </button>
                                        {user.id !== currentUser.id && (
                                            <button
                                                className="btn-delete"
                                                onClick={() => handleDeleteClick(user.id)}
                                                title="Delete"
                                            >
                                                🗑️
                                            </button>
                                        )}
                                    </div>
                                </td>
                            </tr>
                        ))}
                        {users.length === 0 && !isLoading && (
                            <tr>
                                <td colSpan="8" className="empty-state">
                                    No users found
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

export default UserManagement;
