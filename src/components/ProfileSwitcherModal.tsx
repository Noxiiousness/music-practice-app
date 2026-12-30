import { Check, ChevronDown, Pencil, Plus, X } from 'lucide-react';
import { useState } from 'react';
import {
  PROFILE_COLOR_SWATCHES,
  QUICK_PROFILE_PRESETS,
  type UserProfile,
} from '../storage/profiles';

interface ProfileBadgePillProps {
  profile: UserProfile;
  onClick: () => void;
}

export function ProfileBadgePill({ profile, onClick }: ProfileBadgePillProps) {
  return (
    <button
      className="profile-pill"
      aria-label={`Active profile: ${profile.name}. Switch profile`}
      onClick={onClick}
      type="button"
    >
      <span className="profile-dot" style={{ backgroundColor: profile.color }} />
      <span className="profile-pill-name">{profile.name}</span>
      <ChevronDown size={13} />
    </button>
  );
}

interface ProfileSwitcherModalProps {
  profiles: UserProfile[];
  activeProfileId: string;
  onSelectProfile: (id: string) => void;
  onCreateProfile: (name: string, color: string) => void;
  onRenameProfile: (id: string, newName: string) => void;
  onClose: () => void;
}

export function ProfileSwitcherModal({
  profiles,
  activeProfileId,
  onSelectProfile,
  onCreateProfile,
  onRenameProfile,
  onClose,
}: ProfileSwitcherModalProps) {
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState<string>(
    PROFILE_COLOR_SWATCHES[profiles.length % PROFILE_COLOR_SWATCHES.length]
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');

  const existingNames = new Set(profiles.map((p) => p.name.trim().toLowerCase()));
  const availablePresets = QUICK_PROFILE_PRESETS.filter(
    (preset) => !existingNames.has(preset.name.toLowerCase())
  );

  const handleAddSubmit = () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    onCreateProfile(trimmed, newColor);
    setNewName('');
    setNewColor(PROFILE_COLOR_SWATCHES[(profiles.length + 1) % PROFILE_COLOR_SWATCHES.length]);
  };

  const handleSaveRename = (id: string) => {
    const trimmed = editValue.trim();
    if (trimmed) onRenameProfile(id, trimmed);
    setEditingId(null);
    setEditValue('');
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="page-header">
          <div>
            <h3>Profiles</h3>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Shared library • Separate streaks, history & badges
            </div>
          </div>
          <button className="icon-btn" aria-label="Close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {profiles.map((profile) => {
            const isActive = profile.id === activeProfileId;
            const isEditing = editingId === profile.id;
            return (
              <div
                key={profile.id}
                className="card"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '10px 12px',
                  borderColor: isActive ? profile.color : 'var(--outline-variant)',
                  cursor: isEditing ? 'default' : 'pointer',
                }}
                onClick={() => {
                  if (!isEditing) {
                    onSelectProfile(profile.id);
                    onClose();
                  }
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
                  <span
                    className="profile-avatar"
                    style={{ backgroundColor: profile.color }}
                    aria-hidden="true"
                  >
                    {profile.name.slice(0, 1).toUpperCase()}
                  </span>
                  {isEditing ? (
                    <div
                      style={{ display: 'flex', gap: 6, flex: 1 }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        className="input"
                        style={{ padding: '6px 10px', fontSize: 13 }}
                        value={editValue}
                        maxLength={32}
                        autoFocus
                        onChange={(e) => setEditValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSaveRename(profile.id);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                      />
                      <button
                        className="btn btn-primary"
                        style={{ padding: '6px 10px', fontSize: 12 }}
                        onClick={() => handleSaveRename(profile.id)}
                      >
                        Save
                      </button>
                    </div>
                  ) : (
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {profile.name}
                      </div>
                      {isActive && (
                        <div style={{ fontSize: 11, color: 'var(--primary)' }}>Active profile</div>
                      )}
                    </div>
                  )}
                </div>

                {!isEditing && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }} onClick={(e) => e.stopPropagation()}>
                    <button
                      className="icon-btn"
                      aria-label={`Rename ${profile.name}`}
                      onClick={() => {
                        setEditingId(profile.id);
                        setEditValue(profile.name);
                      }}
                    >
                      <Pencil size={15} />
                    </button>
                    {isActive && <Check size={18} color={profile.color} />}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {availablePresets.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>
              Quick Add Family Profile
            </div>
            <div className="chip-row">
              {availablePresets.map((preset) => (
                <button
                  key={preset.name}
                  className="chip"
                  onClick={() => onCreateProfile(preset.name, preset.color)}
                >
                  <span className="profile-dot" style={{ backgroundColor: preset.color }} />
                  + {preset.name}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>
            Add Custom Profile
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="input"
              placeholder="Name (e.g. Sarah, Alex)"
              maxLength={32}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAddSubmit();
              }}
            />
            <button
              className="btn btn-primary"
              disabled={!newName.trim()}
              onClick={handleAddSubmit}
              style={{ flexShrink: 0 }}
            >
              <Plus size={15} /> Add
            </button>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Badge color:</span>
            {PROFILE_COLOR_SWATCHES.map((color) => (
              <button
                key={color}
                type="button"
                aria-label={`Select color ${color}`}
                onClick={() => setNewColor(color)}
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: '50%',
                  backgroundColor: color,
                  border: newColor === color ? '2px solid var(--text)' : '2px solid transparent',
                  cursor: 'pointer',
                  padding: 0,
                }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
