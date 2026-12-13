'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, FolderKanban, FolderPlus, Plus, X } from 'lucide-react';
import { formatRp } from '@/lib/market-analytics';
import { MarketplaceBadge } from '@/components/MarketplaceBadge';
import { ProductThumbnail } from '@/components/ProductThumbnail';
import { useWorkspace } from '@/components/WorkspaceContext';

export function AddToProjectModal() {
  const {
    projectPickerTarget,
    closeProjectPickerModal,
    projects,
    activeProjectId,
    createProject,
    addProductToProject,
    subscription,
    openUpgradeModal
  } = useWorkspace();

  const [mode, setMode] = useState<'existing' | 'new'>('existing');
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectDesc, setNewProjectDesc] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedSummary, setSavedSummary] = useState<string | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!projectPickerTarget) return;
    returnFocusRef.current = document.activeElement as HTMLElement | null;
    setErrorMsg(null);
    setSavedSummary(null);
    setNewProjectName('');
    setNewProjectDesc('');
    if (projects.length > 0) {
      setMode('existing');
      const preferred =
        (activeProjectId && projects.some((p) => p.id === activeProjectId)
          ? activeProjectId
          : projects[0]?.id) || '';
      setSelectedProjectId(preferred);
    } else {
      setMode('new');
      setSelectedProjectId('');
    }
    const timer = window.setTimeout(() => closeBtnRef.current?.focus(), 20);
    return () => {
      window.clearTimeout(timer);
      returnFocusRef.current?.focus?.();
    };
  }, [projectPickerTarget, projects, activeProjectId]);

  useEffect(() => {
    if (!projectPickerTarget) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        closeProjectPickerModal();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [projectPickerTarget, closeProjectPickerModal]);

  if (!projectPickerTarget) return null;

  const { product, onSaved } = projectPickerTarget;

  function handleConfirmSave(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (mode === 'existing') {
      const targetProj = projects.find((p) => p.id === selectedProjectId);
      if (!targetProj) {
        setErrorMsg('Pilih folder project tujuan terlebih dahulu.');
        return;
      }
      addProductToProject(targetProj.id, product);
      onSaved?.(targetProj.id, targetProj.name);
      setSavedSummary(`Tersimpan ke folder "${targetProj.name}".`);
      window.setTimeout(() => closeProjectPickerModal(), 450);
      return;
    }

    const cleanName = newProjectName.replace(/\s+/g, ' ').trim();
    if (cleanName.length < 2) {
      setErrorMsg('Nama project baru minimal 2 karakter.');
      return;
    }
    if (!subscription.isPro && projects.length >= subscription.quotas.maxProjectFolders) {
      closeProjectPickerModal();
      openUpgradeModal(
        `Paket Gratis mendukung maksimal ${subscription.quotas.maxProjectFolders} folder Riset Produk. Upgrade ke Pro untuk folder tanpa batas.`
      );
      return;
    }
    const created = createProject(cleanName, newProjectDesc.trim());
    if (!created) {
      setErrorMsg('Gagal membuat folder project baru.');
      return;
    }
    addProductToProject(created.id, product);
    onSaved?.(created.id, created.name);
    setSavedSummary(`Folder "${created.name}" dibuat & produk tersimpan.`);
    window.setTimeout(() => closeProjectPickerModal(), 450);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-project-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeProjectPickerModal();
      }}
    >
      <div className="bg-white border border-[#E6E6E0] rounded-[18px] w-full max-w-lg overflow-hidden shadow-xl">
        <div className="px-6 py-4 border-b border-[#E6E6E0] flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <FolderKanban className="w-4 h-4 text-[#D44318]" aria-hidden="true" />
              <h2 id="add-project-modal-title" className="font-bold text-base text-[#1A1918]">
                Simpan Produk ke Folder Riset
              </h2>
            </div>
            <p className="text-xs text-[#52524C] mt-0.5">
              Pilih folder project yang sudah ada atau buat folder baru agar riset tidak tercampur.
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={closeProjectPickerModal}
            aria-label="Tutup modal pilihan project"
            className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-full border border-[#E6E6E0] text-[#1A1918] hover:bg-[#F4F4F2]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleConfirmSave} className="p-6 space-y-5">
          {/* Preview SKU */}
          <div className="ledger-subcard p-3.5 flex items-start gap-3">
            <ProductThumbnail
              storedImageUrl={product.storedImageUrl}
              imageUrl={product.imageUrl}
              title={product.title}
              marketplace={product.marketplace || 'shopee'}
              size="md"
            />
            <div className="flex-1 min-w-0 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <MarketplaceBadge marketplace={product.marketplace || 'shopee'} />
                <span className="text-xs font-bold text-[#1A1918] tabular-nums">
                  {product.price > 0 ? formatRp(product.price) : '-'}
                </span>
              </div>
              <p className="text-xs font-semibold text-[#1A1918] line-clamp-2">{product.title}</p>
              {product.shopName && (
                <p className="text-[11px] text-[#52524C] truncate">Toko: {product.shopName}</p>
              )}
            </div>
          </div>

          {/* Mode Tabs */}
          <div
            role="group"
            aria-label="Pilih cara menyimpan project"
            className="grid grid-cols-2 gap-2 p-1 rounded-full bg-[#F9F9F7] border border-[#E6E6E0]"
          >
            <button
              type="button"
              disabled={projects.length === 0}
              onClick={() => {
                setMode('existing');
                setErrorMsg(null);
              }}
              className={`min-h-[36px] rounded-full text-xs font-semibold transition-colors ${
                mode === 'existing'
                  ? 'bg-[#1A1918] text-white'
                  : 'text-[#52524C] hover:text-[#1A1918] disabled:opacity-40'
              }`}
            >
              Pilih Project Ada ({projects.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('new');
                setErrorMsg(null);
              }}
              className={`min-h-[36px] rounded-full text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 ${
                mode === 'new'
                  ? 'bg-[#1A1918] text-white'
                  : 'text-[#52524C] hover:text-[#1A1918]'
              }`}
            >
              <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Buat Project Baru</span>
            </button>
          </div>

          {mode === 'existing' && projects.length > 0 ? (
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {projects.map((proj) => {
                const selected = selectedProjectId === proj.id;
                return (
                  <label
                    key={proj.id}
                    className={`flex items-center justify-between gap-3 p-3 rounded-[12px] border cursor-pointer transition-colors ${
                      selected
                        ? 'border-[#1A1918] bg-[#F9F9F7]'
                        : 'border-[#E6E6E0] bg-white hover:bg-[#F9F9F7]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="radio"
                        name="target-project-picker"
                        value={proj.id}
                        checked={selected}
                        onChange={() => setSelectedProjectId(proj.id)}
                        className="accent-[#1A1918]"
                      />
                      <span className="min-w-0">
                        <span className="block text-xs font-bold text-[#1A1918] truncate">
                          {proj.name}
                        </span>
                        {proj.description && (
                          <span className="block text-[11px] text-[#52524C] truncate">
                            {proj.description}
                          </span>
                        )}
                      </span>
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-white border border-[#E6E6E0] text-[11px] font-semibold text-[#52524C] tabular-nums shrink-0">
                      {proj.products.length} produk
                    </span>
                  </label>
                );
              })}
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label htmlFor="modal-new-project-name" className="block text-xs font-semibold text-[#52524C] mb-1">
                  Nama Folder Project Baru
                </label>
                <input
                  id="modal-new-project-name"
                  type="text"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  placeholder="Contoh: Hijab Voal Premium Q1"
                  className="field-input"
                  autoFocus
                />
              </div>
              <div>
                <label htmlFor="modal-new-project-desc" className="block text-xs font-semibold text-[#52524C] mb-1">
                  Catatan Singkat (Opsional)
                </label>
                <input
                  id="modal-new-project-desc"
                  type="text"
                  value={newProjectDesc}
                  onChange={(e) => setNewProjectDesc(e.target.value)}
                  placeholder="Target harga jual atau pemasok..."
                  className="field-input"
                />
              </div>
            </div>
          )}

          {errorMsg && (
            <div role="alert" className="p-3 rounded-[10px] bg-[#FDECEC] text-[#B91C1C] text-xs font-medium">
              {errorMsg}
            </div>
          )}

          {savedSummary && (
            <div className="p-3 rounded-[10px] bg-[#EBF7EE] text-[#166534] text-xs font-semibold flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{savedSummary}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E6E6E0]">
            <button
              type="button"
              onClick={closeProjectPickerModal}
              className="btn-secondary text-xs min-h-[40px]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={Boolean(savedSummary)}
              className="btn-primary text-xs min-h-[40px]"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Simpan ke Project</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
