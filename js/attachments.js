import { sb, state, esc, toast } from './app.js?v=7';

export const ATTACHMENT_BUCKET = 'forum-media';
export const MAX_ATTACHMENTS = 6;
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

const IMAGE_MIME = /^image\/(png|jpe?g|gif|webp|bmp|avif)$/i;
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|bmp|avif)$/i;

function guessImage(file) {
    if (IMAGE_MIME.test(file.type || '')) return true;
    return !file.type && IMAGE_EXT.test(file.name || '');
}
function imageMime(file) {
    if (IMAGE_MIME.test(file.type || '')) return file.type;
    const name = (file.name || '').toLowerCase();
    if (name.endsWith('.png')) return 'image/png';
    if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
    if (name.endsWith('.gif')) return 'image/gif';
    if (name.endsWith('.webp')) return 'image/webp';
    if (name.endsWith('.bmp')) return 'image/bmp';
    if (name.endsWith('.avif')) return 'image/avif';
    return 'application/octet-stream';
}
function formatBytes(bytes) {
    const value = Number(bytes) || 0;
    if (value < 1024) return `${value} B`;
    if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
    return `${(value / (1024 * 1024)).toFixed(2)} MB`;
}
function safeStorageName(name) {
    const cleaned = String(name || 'file')
        .replace(/[^a-zA-Z0-9._-]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(-80) || 'file';
    return cleaned;
}
function newId() {
    if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') return globalThis.crypto.randomUUID();
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function attachmentFieldMarkup() {
    return `
        <div class="form-row attach-field" data-attach-picker>
            <label>Photos &amp; files</label>
            <div class="attach-actions">
                <label class="btn btn-sm attach-btn">
                    Add photos
                    <input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif" multiple hidden data-attach-images>
                </label>
                <label class="btn btn-sm attach-btn">
                    Add files
                    <input type="file" multiple hidden data-attach-files>
                </label>
                <span class="attach-hint">Up to ${MAX_ATTACHMENTS} files, max 10 MB each</span>
            </div>
            <div class="attach-list" data-attach-list hidden></div>
        </div>
    `;
}

export function bindAttachmentPicker(root) {
    const holder = root.querySelector('[data-attach-picker]');
    if (!holder) {
        return { count: () => 0, upload: async () => [], reset: () => {} };
    }
    const list = holder.querySelector('[data-attach-list]');
    const imagesInput = holder.querySelector('[data-attach-images]');
    const filesInput = holder.querySelector('[data-attach-files]');
    const items = [];

    function renderList() {
        list.hidden = items.length === 0;
        list.innerHTML = items.map(item => `
            <div class="attach-item">
                ${item.isImage
                    ? `<img class="attach-thumb" src="${esc(item.previewUrl)}" alt="">`
                    : `<span class="attach-file-badge">FILE</span>`}
                <div class="attach-item-meta">
                    <span class="attach-item-name">${esc(item.file.name)}</span>
                    <span class="attach-item-size">${esc(formatBytes(item.file.size))}</span>
                </div>
                <button type="button" class="attach-remove" data-attach-remove="${esc(item.id)}" aria-label="Remove attachment">×</button>
            </div>
        `).join('');
    }

    function addFiles(fileList) {
        for (const file of Array.from(fileList || [])) {
            if (!file) continue;
            if (items.length >= MAX_ATTACHMENTS) {
                toast(`You can attach at most ${MAX_ATTACHMENTS} files.`, 'error');
                break;
            }
            if (file.size <= 0) {
                toast(`${file.name} is empty.`, 'error');
                continue;
            }
            if (file.size > MAX_ATTACHMENT_BYTES) {
                toast(`${file.name} is too large (max 10 MB).`, 'error');
                continue;
            }
            const isImage = guessImage(file);
            items.push({
                id: newId(),
                file,
                isImage,
                previewUrl: isImage ? URL.createObjectURL(file) : ''
            });
        }
        renderList();
    }

    imagesInput?.addEventListener('change', () => {
        addFiles(imagesInput.files);
        imagesInput.value = '';
    });
    filesInput?.addEventListener('change', () => {
        addFiles(filesInput.files);
        filesInput.value = '';
    });
    list.addEventListener('click', event => {
        const btn = event.target.closest('[data-attach-remove]');
        if (!btn) return;
        const index = items.findIndex(item => item.id === btn.getAttribute('data-attach-remove'));
        if (index >= 0) {
            const [removed] = items.splice(index, 1);
            if (removed.previewUrl) URL.revokeObjectURL(removed.previewUrl);
            renderList();
        }
    });

    return {
        count: () => items.length,
        async upload({ threadId = null, replyId = null } = {}) {
            if (!items.length) return [];
            if (!state.user?.id) throw new Error('Sign in to upload files.');
            const uploaded = [];
            try {
                for (const item of items) {
                    const contentType = item.isImage ? imageMime(item.file) : 'application/octet-stream';
                    const path = `${state.user.id}/${newId()}-${safeStorageName(item.file.name)}`;
                    const { error } = await sb.storage.from(ATTACHMENT_BUCKET).upload(path, item.file, {
                        contentType,
                        upsert: false
                    });
                    if (error) throw new Error(`Could not upload ${item.file.name}: ${error.message}`);
                    uploaded.push({
                        path,
                        name: item.file.name,
                        type: contentType,
                        size: item.file.size,
                        isImage: item.isImage
                    });
                }
                const rows = uploaded.map(item => ({
                    thread_id: threadId,
                    reply_id: replyId,
                    uploader_id: state.user.id,
                    storage_path: item.path,
                    file_name: item.name.slice(0, 200),
                    mime_type: item.type,
                    size_bytes: item.size,
                    is_image: item.isImage
                }));
                const { data, error } = await sb.from('forum_attachments').insert(rows).select('*');
                if (error) throw new Error(error.message || 'Could not save attachments.');
                return data || [];
            } catch (error) {
                if (uploaded.length) {
                    await sb.storage.from(ATTACHMENT_BUCKET).remove(uploaded.map(item => item.path)).catch(() => {});
                }
                throw error;
            }
        },
        reset() {
            for (const item of items.splice(0)) {
                if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
            }
            renderList();
        }
    };
}

export async function loadThreadAttachments(threadId, replyIds = []) {
    const all = [];
    if (threadId) {
        const { data, error } = await sb
            .from('forum_attachments')
            .select('*')
            .eq('thread_id', threadId)
            .order('created_at', { ascending: true });
        if (error) throw error;
        all.push(...(data || []));
    }
    const uniqueReplyIds = [...new Set((replyIds || []).filter(Boolean))];
    if (uniqueReplyIds.length) {
        const { data, error } = await sb
            .from('forum_attachments')
            .select('*')
            .in('reply_id', uniqueReplyIds)
            .order('created_at', { ascending: true });
        if (error) throw error;
        all.push(...(data || []));
    }
    const withUrls = await Promise.all(all.map(async row => {
        const { data, error } = await sb.storage
            .from(ATTACHMENT_BUCKET)
            .createSignedUrl(row.storage_path, 3600);
        return { ...row, signedUrl: error ? '' : (data?.signedUrl || '') };
    }));
    const thread = withUrls.filter(row => row.thread_id === threadId);
    const replies = new Map();
    for (const row of withUrls) {
        if (!row.reply_id) continue;
        if (!replies.has(row.reply_id)) replies.set(row.reply_id, []);
        replies.get(row.reply_id).push(row);
    }
    return { thread, replies };
}

export function renderAttachments(items = []) {
    if (!items.length) return '';
    const images = items.filter(item => item.is_image && item.signedUrl);
    const files = items.filter(item => !item.is_image && item.signedUrl);
    const parts = [];
    if (images.length) {
        parts.push(`
            <div class="post-photos">
                ${images.map(item => `
                    <a class="post-photo" href="${esc(item.signedUrl)}" target="_blank" rel="noopener" title="${esc(item.file_name)}">
                        <img src="${esc(item.signedUrl)}" alt="${esc(item.file_name)}" loading="lazy">
                    </a>
                `).join('')}
            </div>
        `);
    }
    if (files.length) {
        parts.push(`
            <div class="post-files">
                ${files.map(item => `
                    <a class="post-file" href="${esc(item.signedUrl)}" target="_blank" rel="noopener" download="${esc(item.file_name)}">
                        <span class="post-file-icon">FILE</span>
                        <span class="post-file-meta">
                            <span class="post-file-name">${esc(item.file_name)}</span>
                            <span class="post-file-size">${esc(formatBytes(item.size_bytes))}</span>
                        </span>
                    </a>
                `).join('')}
            </div>
        `);
    }
    if (!parts.length) return '';
    return `<div class="post-attachments">${parts.join('')}</div>`;
}

export async function removeStoredObjects(paths = []) {
    const unique = [...new Set(paths.filter(Boolean))];
    if (!unique.length) return;
    try {
        await sb.storage.from(ATTACHMENT_BUCKET).remove(unique);
    } catch {
        // Best-effort cleanup: deleting the post still cascades attachment rows.
    }
}
