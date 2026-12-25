import { useState, type FormEvent } from 'react';
import { UserRound } from 'lucide-react';
import { api, type AuthUser } from '../api';
import { showToast } from './Toast';

async function readAvatar(file: File): Promise<string> {
  const source = URL.createObjectURL(file);
  try {
    const photo = new Image();
    photo.src = source;
    await photo.decode();
    const side = Math.min(photo.naturalWidth, photo.naturalHeight);
    if (!side) throw new Error('无法读取图片');

    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = Math.min(side, 256);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('无法处理图片');
    context.drawImage(
      photo,
      (photo.naturalWidth - side) / 2,
      (photo.naturalHeight - side) / 2,
      side,
      side,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    return canvas.toDataURL('image/webp', 0.85);
  } finally {
    URL.revokeObjectURL(source);
  }
}

export function PersonalProfileForm({
  user,
  onSaved,
}: {
  user: AuthUser;
  onSaved: (user: AuthUser) => void;
}) {
  const [name, setName] = useState(user.display_name);
  const [avatar, setAvatar] = useState(user.avatar_data_url ?? null);
  const [readingPhoto, setReadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const busy = readingPhoto || saving;
  const nameChanged = name.trim() !== user.display_name;
  const avatarChanged = avatar !== (user.avatar_data_url ?? null);

  async function choosePhoto(file?: File) {
    if (!file) return;
    if (!file.type.startsWith('image/') || file.size > 20 * 1024 * 1024) {
      showToast('请选择 20 MB 以内的图片', 'error');
      return;
    }
    setReadingPhoto(true);
    try {
      setAvatar(await readAvatar(file));
    } catch {
      showToast('无法读取这张图片，请换一张', 'error');
    } finally {
      setReadingPhoto(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !name.trim() || (!nameChanged && !avatarChanged)) return;
    setSaving(true);
    try {
      const result = await api.authUpdateProfile({
        display_name: name,
        avatar_data_url: avatarChanged ? avatar : undefined,
      });
      onSaved(result.user);
      showToast('个人资料已更新', 'success');
    } catch {
      showToast('个人资料保存失败，请重试', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save}>
      <fieldset disabled={busy} className="space-y-6">
        <div className="flex flex-col items-center gap-3.5 rounded-[18px] bg-raised p-6">
          <span className="flex size-20 items-center justify-center overflow-hidden rounded-full bg-surface text-accent">
            {avatar ? (
              <img src={avatar} alt="头像" className="size-full object-cover" />
            ) : (
              <UserRound className="size-9" aria-hidden="true" />
            )}
          </span>
          <div className="flex flex-wrap justify-center gap-2">
            <label className="relative inline-flex min-h-10 cursor-pointer items-center rounded-full bg-surface px-4 text-[14px] font-semibold text-fg focus-within:outline-2 focus-within:outline-accent">
              {readingPhoto ? '正在读取…' : '更换头像'}
              <input
                type="file"
                accept="image/*"
                aria-label="更换头像"
                className="sr-only"
                onChange={(event) => {
                  const input = event.currentTarget;
                  const file = input.files?.[0];
                  input.value = '';
                  void choosePhoto(file);
                }}
              />
            </label>
            {avatar && (
              <button
                type="button"
                onClick={() => setAvatar(null)}
                className="min-h-10 rounded-full px-3 text-[14px] font-medium text-muted"
              >
                移除
              </button>
            )}
          </div>
        </div>

        <label className="block space-y-2">
          <span className="px-1 text-[13px] font-semibold text-muted">昵称</span>
          <input
            type="text"
            required
            maxLength={32}
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="h-12 w-full rounded-[14px] bg-raised px-4 text-[16px] font-medium text-fg outline-none focus:ring-1 focus:ring-accent"
          />
        </label>

        <button
          type="submit"
          disabled={!name.trim() || (!nameChanged && !avatarChanged)}
          className="volt-btn min-h-12 w-full rounded-full text-[15px] disabled:opacity-45"
        >
          {saving ? '保存中…' : '保存'}
        </button>
      </fieldset>
    </form>
  );
}
