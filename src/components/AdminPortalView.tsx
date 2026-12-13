import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { KeyRound, Plus, Trash2, Unlock, X } from 'lucide-react';
import { ModalBackdrop } from './ModalBackdrop.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import {
  apiRequest,
  type AppSettings,
  type AuditLogEntry,
  type UserProfile,
  type VehicleType,
} from '../services/api.ts';

export type AdminSubTab = 'users' | 'types' | 'audit' | 'settings';

export function AdminPortalView({
  subTab,
  onSettingsUpdated,
}: {
  subTab: AdminSubTab;
  onSettingsUpdated: () => void;
}) {
  if (subTab === 'users') return <UsersPanel />;
  if (subTab === 'types') return <VehicleTypesPanel />;
  if (subTab === 'audit') return <AuditLogPanel />;
  return <SettingsPanel onUpdated={onSettingsUpdated} />;
}

function UsersPanel() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [resetUser, setResetUser] = useState<UserProfile | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  // Create / Edit state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'admin' | 'staff'>('staff');
  const [canManageAll, setCanManageAll] = useState(false);
  const [mustChangePassword, setMustChangePassword] = useState(true);

  const [resetPasswordVal, setResetPasswordVal] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ users: UserProfile[] }>('/api/users');
      setUsers(res.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load users.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const openCreate = () => {
    setUsername('');
    setPassword('');
    setFullName('');
    setMobile('');
    setEmail('');
    setRole('staff');
    setCanManageAll(false);
    setMustChangePassword(true);
    setError(null);
    setShowCreate(true);
  };

  const openEdit = (u: UserProfile) => {
    setEditingUser(u);
    setFullName(u.fullName);
    setMobile(u.mobile ?? '');
    setEmail(u.email ?? '');
    setRole(u.role);
    setCanManageAll(u.canManageAll);
    setError(null);
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          username,
          password,
          fullName,
          mobile,
          email,
          role,
          canManageAll,
          mustChangePassword,
        }),
      });
      setShowCreate(false);
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create user.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdate = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest(`/api/users/${editingUser.id}`, {
        method: 'PUT',
        body: JSON.stringify({ fullName, mobile, email, role, canManageAll }),
      });
      setEditingUser(null);
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (u: UserProfile) => {
    setError(null);
    try {
      await apiRequest(`/api/users/${u.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isActive: !u.isActive }),
      });
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status.');
    }
  };

  const handleUnlock = async (u: UserProfile) => {
    setError(null);
    try {
      await apiRequest(`/api/users/${u.id}`, {
        method: 'PUT',
        body: JSON.stringify({ unlockAccount: true }),
      });
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to unlock user.');
    }
  };

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetUser) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest(`/api/users/${resetUser.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword: resetPasswordVal, mustChangePassword: true }),
      });
      setResetUser(null);
      setResetPasswordVal('');
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteUser = async (id: number) => {
    setError(null);
    try {
      await apiRequest(`/api/users/${id}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">User Management</h2>
          <p className="text-xs text-slate-500">
            Provision staff User IDs, set temporary passwords, and control booking permissions.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Create User</span>
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-3 px-4">User ID</th>
                <th className="py-3 px-4">Full Name</th>
                <th className="py-3 px-4">Role &amp; Access</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Last Login</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-slate-400">
                    Loading accounts...
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const isLocked = u.lockedUntil && new Date(u.lockedUntil) > new Date();
                  return (
                    <tr key={u.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                        {u.username}
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-medium text-slate-900">{u.fullName}</span>
                        {u.mobile && (
                          <span className="font-mono text-slate-500 block">{u.mobile}</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-medium text-slate-800">
                          {u.role === 'admin' ? 'Administrator' : 'Staff'}
                        </span>
                        <span className="text-slate-400 block">
                          {u.role === 'admin' || u.canManageAll
                            ? 'Can edit/delete all records'
                            : 'View all · Edit/delete own only'}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`font-medium ${
                            !u.isActive
                              ? 'text-red-700'
                              : isLocked
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                          }`}
                        >
                          {!u.isActive ? 'Deactivated' : isLocked ? 'Locked (5 fails)' : 'Active'}
                        </span>
                        {u.mustChangePassword && (
                          <span className="text-slate-400 block">Must change password</span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-500">
                        {u.lastLogin ? new Date(u.lastLogin).toLocaleDateString('en-IN') : 'Never'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {confirmDeleteId === u.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleDeleteUser(u.id)}
                              className="px-2 py-1 text-[11px] font-semibold text-white bg-red-600 rounded"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 text-[11px] text-slate-600 border border-slate-300 rounded"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-2">
                            {isLocked && (
                              <button
                                type="button"
                                onClick={() => void handleUnlock(u)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-amber-700 border border-amber-300 rounded hover:bg-amber-50"
                              >
                                <Unlock className="w-3 h-3" />
                                <span>Unlock</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEdit(u)}
                              className="px-2 py-1 text-[11px] font-medium text-slate-700 border border-slate-300 rounded hover:bg-slate-50"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setResetUser(u);
                                setResetPasswordVal('');
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 border border-slate-300 rounded hover:bg-slate-50"
                            >
                              <KeyRound className="w-3 h-3" />
                              <span>Reset PW</span>
                            </button>
                            {u.id !== currentUser?.id && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handleToggleActive(u)}
                                  className="px-2 py-1 text-[11px] font-medium text-slate-700 border border-slate-300 rounded hover:bg-slate-50"
                                >
                                  {u.isActive ? 'Deactivate' : 'Activate'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(u.id)}
                                  className="p-1 text-slate-400 hover:text-red-600"
                                  title="Delete unused user"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create User Modal */}
      {showCreate && (
        <ModalBackdrop onClose={() => setShowCreate(false)}>
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 cursor-default">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-base font-bold text-slate-900">Create Staff / Admin</h3>
              <button type="button" onClick={() => setShowCreate(false)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">User ID *</label>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="staff01"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Temporary Password *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Mobile</label>
                  <input
                    type="tel"
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as 'admin' | 'staff')}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="staff">Staff</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
              </div>
              {role === 'staff' && (
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={canManageAll}
                    onChange={(e) => setCanManageAll(e.target.checked)}
                  />
                  <span>Grant permission to edit/delete all bookings</span>
                </label>
              )}
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={mustChangePassword}
                  onChange={(e) => setMustChangePassword(e.target.checked)}
                />
                <span>Force password change on first login</span>
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-3.5 py-2 text-xs border border-slate-300 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg"
                >
                  {submitting ? 'Creating...' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </ModalBackdrop>
      )}

      {/* Edit User Modal */}
      {editingUser && (
        <ModalBackdrop onClose={() => setEditingUser(null)}>
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 cursor-default">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-base font-bold text-slate-900">
                Edit User ({editingUser.username})
              </h3>
              <button type="button" onClick={() => setEditingUser(null)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleUpdate} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Mobile</label>
                  <input
                    type="tel"
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
                  <select
                    value={role}
                    disabled={editingUser.id === currentUser?.id}
                    onChange={(e) => setRole(e.target.value as 'admin' | 'staff')}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:opacity-60"
                  >
                    <option value="staff">Staff</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
              </div>
              {role === 'staff' && (
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={canManageAll}
                    onChange={(e) => setCanManageAll(e.target.checked)}
                  />
                  <span>Grant permission to edit/delete all bookings</span>
                </label>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-3.5 py-2 text-xs border border-slate-300 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg"
                >
                  {submitting ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </ModalBackdrop>
      )}

      {/* Reset Password Modal */}
      {resetUser && (
        <ModalBackdrop onClose={() => setResetUser(null)}>
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-sm p-6 cursor-default">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-base font-bold text-slate-900">
                Reset Password ({resetUser.username})
              </h3>
              <button type="button" onClick={() => setResetUser(null)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleResetPassword} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  New Temporary Password (min 6 chars)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={resetPasswordVal}
                  onChange={(e) => setResetPasswordVal(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <p className="text-xs text-slate-500">
                User will be prompted to set a personal password on next login.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetUser(null)}
                  className="px-3.5 py-2 text-xs border border-slate-300 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg"
                >
                  Reset Password
                </button>
              </div>
            </form>
          </div>
        </ModalBackdrop>
      )}
    </div>
  );
}

function VehicleTypesPanel() {
  const [types, setTypes] = useState<VehicleType[]>([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);

  const loadTypes = useCallback(async () => {
    try {
      const res = await apiRequest<{ vehicleTypes: VehicleType[] }>('/api/vehicle-types');
      setTypes(res.vehicleTypes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load vehicle types.');
    }
  }, []);

  useEffect(() => {
    void loadTypes();
  }, [loadTypes]);

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/vehicle-types', {
        method: 'POST',
        body: JSON.stringify({ name, description }),
      });
      setName('');
      setDescription('');
      await loadTypes();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add type.');
    }
  };

  const toggleActive = async (vt: VehicleType) => {
    setError(null);
    try {
      await apiRequest(`/api/vehicle-types/${vt.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isActive: !vt.isActive }),
      });
      await loadTypes();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update type.');
    }
  };

  const handleDelete = async (id: number) => {
    setError(null);
    try {
      await apiRequest(`/api/vehicle-types/${id}`, { method: 'DELETE' });
      await loadTypes();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete type.');
    }
  };

  return (
    <div className="space-y-4 max-w-3xl">
      <div>
        <h2 className="font-display text-lg font-bold text-slate-900">Vehicle Types</h2>
        <p className="text-xs text-slate-500">
          Manage categories shown in the New Booking vehicle type dropdown.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      )}

      <form
        onSubmit={handleAdd}
        className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap gap-3 items-end"
      >
        <div className="flex-1 min-w-[160px]">
          <label className="block text-xs font-medium text-slate-700 mb-1">Type Name *</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Trailer"
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
        </div>
        <div className="flex-[2] min-w-[200px]">
          <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional description"
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
        </div>
        <button
          type="submit"
          className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
        >
          Add Type
        </button>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
        {types.map((vt) => (
          <div key={vt.id} className="p-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-slate-900">{vt.name}</p>
              <p className="text-xs text-slate-500">{vt.description || 'No description'}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void toggleActive(vt)}
                className={`px-2.5 py-1 text-xs font-medium border rounded-md ${
                  vt.isActive
                    ? 'border-emerald-300 text-emerald-700 bg-emerald-50'
                    : 'border-slate-300 text-slate-500'
                }`}
              >
                {vt.isActive ? 'Active' : 'Inactive'}
              </button>
              <button
                type="button"
                onClick={() => void handleDelete(vt.id)}
                className="p-1.5 text-slate-400 hover:text-red-600"
                title="Delete unused type"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function AuditLogPanel() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [entity, setEntity] = useState('');
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams({ page: String(page), limit: '20' });
    if (entity) params.set('entity', entity);
    if (action) params.set('action', action);

    apiRequest<{ items: AuditLogEntry[]; totalPages: number }>(
      `/api/audit-logs?${params.toString()}`,
    )
      .then((res) => {
        setLogs(res.items);
        setTotalPages(res.totalPages);
      })
      .finally(() => setLoading(false));
  }, [entity, action, page]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">Activity &amp; Audit Log</h2>
          <p className="text-xs text-slate-500">
            Complete trail of creations, edits, deletions, logins, and report exports.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={entity}
            onChange={(e) => {
              setEntity(e.target.value);
              setPage(1);
            }}
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">All Entities</option>
            <option value="booking">Bookings</option>
            <option value="payment">Payments</option>
            <option value="user">Users</option>
            <option value="vehicle_type">Vehicle Types</option>
            <option value="settings">Settings</option>
            <option value="auth">Authentication</option>
            <option value="report">Reports</option>
          </select>

          <select
            value={action}
            onChange={(e) => {
              setAction(e.target.value);
              setPage(1);
            }}
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">All Actions</option>
            <option value="CREATE">CREATE</option>
            <option value="UPDATE">UPDATE</option>
            <option value="DELETE">DELETE</option>
            <option value="LOGIN">LOGIN</option>
            <option value="LOCKOUT">LOCKOUT</option>
            <option value="RESET_PASSWORD">RESET_PASSWORD</option>
            <option value="CHANGE_PASSWORD">CHANGE_PASSWORD</option>
            <option value="EXPORT">EXPORT</option>
          </select>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-4">Actor</th>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Entity</th>
                <th className="py-3 px-4">Record ID</th>
                <th className="py-3 px-4 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-slate-400">
                    Loading audit logs...
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <>
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 px-4 font-mono font-medium text-slate-900">
                        {log.actorUsername}
                      </td>
                      <td className="py-2.5 px-4 font-mono font-semibold text-slate-800">
                        {log.action}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">{log.entity}</td>
                      <td className="py-2.5 px-4 font-mono text-slate-600">{log.entityId || '—'}</td>
                      <td className="py-2.5 px-4 text-right">
                        {(log.oldValue || log.newValue) && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedId((prev) => (prev === log.id ? null : log.id))
                            }
                            className="text-xs font-medium text-slate-700 hover:underline"
                          >
                            {expandedId === log.id ? 'Hide JSON' : 'View Diff'}
                          </button>
                        )}
                      </td>
                    </tr>
                    {expandedId === log.id && (
                      <tr key={`${log.id}-detail`} className="bg-slate-50">
                        <td colSpan={6} className="p-4">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[11px] font-mono">
                            {log.oldValue && (
                              <div>
                                <p className="font-semibold text-slate-500 mb-1">Previous Value</p>
                                <pre className="bg-white border border-slate-200 rounded p-2.5 overflow-x-auto">
                                  {JSON.stringify(log.oldValue, null, 2)}
                                </pre>
                              </div>
                            )}
                            {log.newValue && (
                              <div>
                                <p className="font-semibold text-slate-500 mb-1">New Value</p>
                                <pre className="bg-white border border-slate-200 rounded p-2.5 overflow-x-auto">
                                  {JSON.stringify(log.newValue, null, 2)}
                                </pre>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
          <span>
            Page {page} of {totalPages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="px-3 py-1 border border-slate-300 rounded disabled:opacity-40"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1 border border-slate-300 rounded disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function SettingsPanel({ onUpdated }: { onUpdated: () => void }) {
  const { settings } = useAuth();
  const [form, setForm] = useState<AppSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      await apiRequest('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      setMessage('Business and currency settings saved.');
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleSeedSamples = async () => {
    setSeeding(true);
    setMessage(null);
    setError(null);
    try {
      const res = await apiRequest<{ seededCount: number }>('/api/admin/seed-samples', {
        method: 'POST',
      });
      setMessage(`Loaded ${res.seededCount} sample bookings.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not seed samples.');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-5 max-w-2xl">
      <div>
        <h2 className="font-display text-lg font-bold text-slate-900">
          Business &amp; Currency Settings
        </h2>
        <p className="text-xs text-slate-500">
          Configure company branding, receipt footer, and currency formatting across reports.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      )}
      {message && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
          {message}
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
      >
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">Business Name *</label>
          <input
            type="text"
            required
            value={form.businessName}
            onChange={(e) => setForm({ ...form, businessName: e.target.value })}
            className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Business Phone
            </label>
            <input
              type="text"
              value={form.businessPhone ?? ''}
              onChange={(e) => setForm({ ...form, businessPhone: e.target.value })}
              className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Logo URL (Optional https://)
            </label>
            <input
              type="url"
              value={form.logoUrl ?? ''}
              onChange={(e) => setForm({ ...form, logoUrl: e.target.value })}
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Business Address
          </label>
          <input
            type="text"
            value={form.businessAddress ?? ''}
            onChange={(e) => setForm({ ...form, businessAddress: e.target.value })}
            className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>

        <div className="grid grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Currency Code
            </label>
            <input
              type="text"
              required
              value={form.currencyCode}
              onChange={(e) => setForm({ ...form, currencyCode: e.target.value.toUpperCase() })}
              className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Symbol</label>
            <input
              type="text"
              required
              value={form.currencySymbol}
              onChange={(e) => setForm({ ...form, currencySymbol: e.target.value })}
              className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Number Locale
            </label>
            <select
              value={form.currencyLocale}
              onChange={(e) => setForm({ ...form, currencyLocale: e.target.value })}
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="en-IN">en-IN (1,25,000.00)</option>
              <option value="en-US">en-US (125,000.00)</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Receipt Footer Text
          </label>
          <textarea
            rows={2}
            value={form.receiptFooter ?? ''}
            onChange={(e) => setForm({ ...form, receiptFooter: e.target.value })}
            className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
          <button
            type="button"
            disabled={seeding}
            onClick={() => void handleSeedSamples()}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            {seeding ? 'Loading Samples...' : 'Seed Sample Bookings (If Empty)'}
          </button>

          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
          >
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>
    </div>
  );
}
