/**
 * Generates the full-page Chrome & Brave MV3 Options UI (options.html, options.css, options.js)
 * included inside bookmark-rules-chrome-brave-mv3.zip.
 *
 * Strictly complies with Manifest V3 CSP:
 * - Zero inline <script> tags
 * - Zero inline event handlers (onclick=, etc.)
 * - Zero innerHTML assignments (uses createElement + textContent exclusively)
 * - Zero external network requests (connect-src 'none')
 */

export function createOptionsHtml(): string {
  return `<!doctype html>
<html lang="id">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Bookmark Rules — Pengaturan Aturan &amp; Duplikat</title>
    <link rel="stylesheet" href="options.css" />
  </head>
  <body>
    <div class="layout">
      <header class="header">
        <div class="header-inner">
          <div class="brand-wrap">
            <h1>Bookmark Rules</h1>
            <span class="subtitle">Pengelola Aturan, Tag, Duplikat &amp; Cadangan Lokal</span>
          </div>
          <div class="header-actions">
            <label class="toggle-chip">
              <input type="checkbox" id="autoSortHeaderToggle" />
              <span>Sortir Otomatis saat Tambah</span>
            </label>
            <button type="button" id="runPreviewBtn" class="btn btn-primary">
              Pratinjau &amp; Sortir Sekarang
            </button>
          </div>
        </div>
        <nav class="tabs" role="tablist" aria-label="Menu pengaturan ekstensi">
          <button type="button" class="tab active" data-tab="rules" role="tab" aria-selected="true">
            Aturan Sortir
          </button>
          <button type="button" class="tab" data-tab="analyzer" id="analyzerTabBtn" role="tab" aria-selected="false">
            Analisis Folder Alami
          </button>
          <button type="button" class="tab" data-tab="bookmarks" role="tab" aria-selected="false">
            Bookmark, Tag &amp; Kategori
          </button>
          <button type="button" class="tab" data-tab="duplicates" id="duplicatesTabBtn" role="tab" aria-selected="false">
            Deteksi Duplikat
          </button>
          <button type="button" class="tab" data-tab="io" role="tab" aria-selected="false">
            Impor &amp; Ekspor
          </button>
        </nav>
      </header>

      <main class="container">
        <p id="globalNotice" class="notice" role="status" hidden></p>

        <!-- TAB 1: RULES -->
        <section id="panel-rules" class="tab-panel">
          <div id="validationCard" class="card">
            <div class="card-head">
              <div>
                <h2 id="validationTitle">Validasi Otomatis Aturan</h2>
                <p id="validationSubtitle" class="muted">Memeriksa validitas pola dan potensi konflik antar aturan secara otomatis.</p>
              </div>
              <span id="validationSummaryCounts" class="mono muted">0 Error · 0 Konflik · 0 Peringatan</span>
            </div>
            <div id="validationIssuesList" class="divide-list" hidden></div>
          </div>

          <div id="analyzerCallout" class="callout-banner" hidden>
            <p id="analyzerCalloutText" class="callout-text"></p>
            <button type="button" id="openAnalyzerFromCalloutBtn" class="btn btn-secondary btn-sm">
              Tinjau Usulan Aturan →
            </button>
          </div>

          <div class="card">
            <div class="card-head">
              <div>
                <h2>Daftar Aturan Sortir</h2>
                <p class="muted">Dievaluasi berurutan dari prioritas #1. Aturan pertama yang cocok menentukan folder tujuan.</p>
              </div>
              <span id="rulesCountLabel" class="mono muted">0 aturan</span>
            </div>
            <div id="rulesMetaBar" class="meta-strip" hidden>
              <span id="rulesRangeText" class="mono muted"></span>
              <label class="inline-check">
                <span class="muted">Per halaman:</span>
                <select id="rulesPageSizeSelect" class="compact-select" aria-label="Jumlah aturan per halaman">
                  <option value="5">5 aturan</option>
                  <option value="10" selected>10 aturan</option>
                  <option value="25">25 aturan</option>
                  <option value="50">50 aturan</option>
                </select>
              </label>
            </div>
            <div id="rulesList" class="divide-list"></div>
            <nav id="rulesPagination" class="pagination-bar" aria-label="Paginasi daftar aturan sortir" hidden></nav>
          </div>

          <div class="grid-two">
            <div class="card">
              <div class="card-head">
                <div>
                  <h2 id="ruleFormHeading">Tambah Aturan Baru</h2>
                  <p class="muted">Kombinasikan domain, path, judul, tag, atau kategori kustom.</p>
                </div>
              </div>
              <form id="ruleForm" class="form-body">
                <input type="hidden" id="editRuleId" value="" />
                <div class="field-row">
                  <div class="field">
                    <label for="ruleName">Nama Aturan</label>
                    <input type="text" id="ruleName" placeholder="Contoh: GitHub Pull Request" required />
                  </div>
                  <div class="field">
                    <label for="ruleTarget">Folder Tujuan (gunakan / untuk subfolder)</label>
                    <input type="text" id="ruleTarget" placeholder="Pengembangan / Pull Request" required />
                  </div>
                </div>

                <div class="field-row-3">
                  <div class="field">
                    <label for="ruleDomain">Domain (pisah koma)</label>
                    <input type="text" id="ruleDomain" class="mono" placeholder="github.com, *.gitlab.com" />
                  </div>
                  <div class="field">
                    <label for="rulePath">Pola Path</label>
                    <input type="text" id="rulePath" class="mono" placeholder="/docs/ atau /*/pull/*" />
                  </div>
                  <div class="field">
                    <label for="rulePathMode">Mode Path</label>
                    <select id="rulePathMode">
                      <option value="contains">Mengandung (contains)</option>
                      <option value="prefix">Diawali (prefix)</option>
                      <option value="glob">Wildcard (glob *)</option>
                      <option value="exact">Persis (exact)</option>
                    </select>
                  </div>
                </div>

                <div class="field-row-3">
                  <div class="field">
                    <label for="ruleTitleKw">Kata Kunci Judul</label>
                    <input type="text" id="ruleTitleKw" placeholder="panduan, tutorial" />
                  </div>
                  <div class="field">
                    <label for="ruleMatchTags">Cocokkan Tag (pisah koma)</label>
                    <input type="text" id="ruleMatchTags" placeholder="riset, keamanan" />
                  </div>
                  <div class="field">
                    <label for="ruleMatchCategory">Cocokkan Kategori</label>
                    <select id="ruleMatchCategory">
                      <option value="">Apa saja</option>
                    </select>
                  </div>
                </div>

                <div class="field-row">
                  <div class="field">
                    <label for="ruleAssignTags">Auto-Tambahkan Tag (Opsional)</label>
                    <input type="text" id="ruleAssignTags" placeholder="dokumentasi" />
                  </div>
                  <div class="field">
                    <label for="ruleAssignCategory">Auto-Tetapkan Kategori (Opsional)</label>
                    <select id="ruleAssignCategory">
                      <option value="">Biarkan seperti semula</option>
                    </select>
                  </div>
                </div>

                <div id="ruleDraftPreview" class="warn-box" role="status" hidden></div>
                <p id="ruleFormError" class="error-box" role="alert" hidden></p>

                <div class="form-actions">
                  <button type="submit" id="saveRuleBtn" class="btn btn-primary">Simpan Aturan</button>
                  <button type="button" id="cancelEditRuleBtn" class="btn btn-secondary" hidden>Batal Edit</button>
                </div>
              </form>
            </div>

            <div class="stack">
              <div class="card">
                <div class="card-head">
                  <div>
                    <h2>Uji Pola URL Langsung</h2>
                    <p class="muted">Periksa aturan mana yang akan menangkap URL sebelum diterapkan.</p>
                  </div>
                </div>
                <div class="form-body">
                  <div class="field">
                    <label for="testerUrl">URL Uji</label>
                    <input type="text" id="testerUrl" class="mono" value="https://github.com/org/repo/pull/42" />
                  </div>
                  <div class="field-row">
                    <div class="field">
                      <label for="testerTitle">Judul Uji</label>
                      <input type="text" id="testerTitle" value="Pull Request Baru" />
                    </div>
                    <div class="field">
                      <label for="testerTag">Tag Uji</label>
                      <input type="text" id="testerTag" placeholder="riset" />
                    </div>
                  </div>
                  <div id="testerResult" class="info-box"></div>
                </div>
              </div>

              <div class="card">
                <div class="card-head">
                  <h2>Kategori &amp; Tag Kustom</h2>
                </div>
                <div class="form-body">
                  <p class="field-label">Kategori tersedia</p>
                  <p id="categoriesText" class="muted"></p>
                  <form id="addCategoryForm" class="inline-form">
                    <input type="text" id="newCategoryInput" placeholder="Tambah kategori baru" />
                    <button type="submit" class="btn btn-secondary">Tambah</button>
                  </form>

                  <p class="field-label spaced-top">Tag tersedia</p>
                  <p id="tagsText" class="mono muted"></p>
                  <form id="addTagForm" class="inline-form">
                    <input type="text" id="newTagInput" class="mono" placeholder="nama-tag" />
                    <button type="submit" class="btn btn-secondary">Tambah</button>
                  </form>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- TAB 1B: NATURAL FOLDER ANALYZER (UNWRITTEN RULES) -->
        <section id="panel-analyzer" class="tab-panel" hidden>
          <div class="card">
            <div class="card-head">
              <div>
                <h2>Analisis Struktur Folder Alami → Usulan Aturan Resmi</h2>
                <p class="muted">Memindai folder bookmark yang sudah Anda susun secara alami untuk mendeteksi aturan tidak tertulis (pola domain, path, tag, kategori, atau judul) lalu mengubahnya menjadi aturan resmi.</p>
              </div>
              <div class="row-actions">
                <button type="button" id="promoteAllAnalyzerBtn" class="btn btn-primary btn-sm" hidden>
                  Resmikan Semua
                </button>
                <button type="button" id="rescanAnalyzerBtn" class="btn btn-secondary btn-sm">
                  Pindai Ulang
                </button>
              </div>
            </div>
            <div class="kpi-grid">
              <div class="kpi-cell">
                <span class="muted">Folder Dianalisis</span>
                <strong id="analyzerFoldersCount" class="kpi-value">0</strong>
              </div>
              <div class="kpi-cell">
                <span class="muted">Sudah Tercakup Aturan</span>
                <strong id="analyzerCoveredCount" class="kpi-value kpi-success">0</strong>
              </div>
              <div class="kpi-cell">
                <span class="muted">Usulan Aturan Baru</span>
                <strong id="analyzerProposalsCount" class="kpi-value kpi-accent">0</strong>
              </div>
              <div class="kpi-cell">
                <span class="muted">Dilewati (Pola Lemah)</span>
                <strong id="analyzerSkippedCount" class="kpi-value">0</strong>
              </div>
            </div>
          </div>

          <div id="analyzerMetaBar" class="card meta-strip" hidden>
            <span id="analyzerRangeText" class="mono muted"></span>
            <label class="inline-check">
              <span class="muted">Per halaman:</span>
              <select id="analyzerPageSizeSelect" class="compact-select" aria-label="Jumlah usulan per halaman">
                <option value="5">5 usulan</option>
                <option value="10" selected>10 usulan</option>
                <option value="25">25 usulan</option>
              </select>
            </label>
          </div>
          <div id="analyzerProposalsList" class="stack"></div>
          <nav id="analyzerPagination" class="pagination-bar" aria-label="Paginasi usulan folder alami" hidden></nav>
        </section>

        <!-- TAB 2: BOOKMARKS, TAGS & CATEGORIES -->
        <section id="panel-bookmarks" class="tab-panel" hidden>
          <div class="card">
            <div class="card-head">
              <div>
                <h2>Bookmark Browser &amp; Label Tag/Kategori</h2>
                <p class="muted">Tambahkan tag atau kategori lokal ke bookmark Chrome/Brave Anda agar dapat disortir oleh aturan berbasis tag/kategori.</p>
              </div>
              <input type="search" id="bookmarkSearchInput" class="search-input" placeholder="Cari judul atau URL..." />
            </div>
            <div id="bookmarksMetaBar" class="meta-strip" hidden>
              <span id="bookmarksRangeText" class="mono muted"></span>
              <label class="inline-check">
                <span class="muted">Per halaman:</span>
                <select id="bookmarksPageSizeSelect" class="compact-select" aria-label="Jumlah bookmark per halaman">
                  <option value="10">10 bookmark</option>
                  <option value="25" selected>25 bookmark</option>
                  <option value="50">50 bookmark</option>
                  <option value="100">100 bookmark</option>
                </select>
              </label>
            </div>
            <div id="bookmarksList" class="divide-list"></div>
            <nav id="bookmarksPagination" class="pagination-bar" aria-label="Paginasi daftar bookmark" hidden></nav>
          </div>
        </section>

        <!-- TAB 3: DUPLICATES -->
        <section id="panel-duplicates" class="tab-panel" hidden>
          <div class="grid-two-wide">
            <div class="card">
              <div class="card-head">
                <div>
                  <h2>Pemindai Duplikat (URL Persis &amp; Lintas Domain)</h2>
                  <p class="muted">Mendeteksi tautan ganda walaupun domainnya berubah tetapi path-nya sama.</p>
                </div>
                <button type="button" id="rescanDuplicatesBtn" class="btn btn-secondary">Pindai Ulang</button>
              </div>
              <div class="settings-strip">
                <div class="filter-tabs" role="group" aria-label="Filter jenis duplikat">
                  <button type="button" id="dupFilterAll" class="filter-btn active" data-dup-filter="all">Semua (0)</button>
                  <button type="button" id="dupFilterCross" class="filter-btn" data-dup-filter="cross_domain">Lintas Domain (0)</button>
                  <button type="button" id="dupFilterExact" class="filter-btn" data-dup-filter="exact">URL Persis (0)</button>
                </div>
                <label class="inline-check">
                  <input type="checkbox" id="stripTrackingToggle" />
                  <span>Abaikan parameter pelacak (utm_*, fbclid, ref)</span>
                </label>
                <label class="inline-check">
                  <span>Segmen path min. lintas domain:</span>
                  <select id="minSegmentsSelect" class="compact-select">
                    <option value="1">1 segmen</option>
                    <option value="2">2 segmen</option>
                    <option value="3">3 segmen</option>
                  </select>
                </label>
              </div>
              <div id="duplicatesMetaBar" class="meta-strip" hidden>
                <span id="duplicatesRangeText" class="mono muted"></span>
                <label class="inline-check">
                  <span class="muted">Per halaman:</span>
                  <select id="dupPageSizeSelect" class="compact-select" aria-label="Jumlah grup duplikat per halaman">
                    <option value="5">5 grup</option>
                    <option value="10" selected>10 grup</option>
                    <option value="25">25 grup</option>
                    <option value="50">50 grup</option>
                  </select>
                </label>
              </div>
              <div id="duplicatesList" class="divide-list"></div>
              <nav id="duplicatesPagination" class="pagination-bar" aria-label="Paginasi temuan duplikat" hidden></nav>
            </div>

            <div class="card">
              <div class="card-head">
                <div>
                  <h2>Alias Migrasi Domain</h2>
                  <p class="muted">Pasangkan domain lama dan baru (contoh: twitter.com → x.com).</p>
                </div>
              </div>
              <div id="aliasesList" class="divide-list"></div>
              <form id="addAliasForm" class="form-body border-top">
                <div class="field">
                  <label for="aliasFromInput">Domain Lama</label>
                  <input type="text" id="aliasFromInput" class="mono" placeholder="twitter.com" required />
                </div>
                <div class="field">
                  <label for="aliasToInput">Domain Baru</label>
                  <input type="text" id="aliasToInput" class="mono" placeholder="x.com" required />
                </div>
                <div class="field">
                  <label for="aliasNoteInput">Catatan (Opsional)</label>
                  <input type="text" id="aliasNoteInput" placeholder="Migrasi domain" />
                </div>
                <button type="submit" class="btn btn-secondary">Tambah Alias Domain</button>
              </form>
            </div>
          </div>
        </section>

        <!-- TAB 4: IMPORT / EXPORT -->
        <section id="panel-io" class="tab-panel" hidden>
          <div class="grid-two">
            <div class="card">
              <div class="card-head">
                <div>
                  <h2>Ekspor Aturan ke JSON</h2>
                  <p class="muted">Simpan seluruh aturan, kategori, tag, alias domain, dan pengaturan lokal.</p>
                </div>
                <button type="button" id="downloadJsonBtn" class="btn btn-primary">Unduh JSON</button>
              </div>
              <div class="form-body">
                <textarea id="exportJsonArea" class="code-area" rows="16" readonly></textarea>
              </div>
            </div>

            <div class="card">
              <div class="card-head">
                <div>
                  <h2>Impor Aturan dari JSON</h2>
                  <p class="muted">Pilih berkas .json atau tempel langsung. Skema divalidasi ketat sebelum diterapkan.</p>
                </div>
              </div>
              <div class="form-body">
                <div class="field-row">
                  <div class="field">
                    <label for="importFileInput">Unggah Berkas .json</label>
                    <input type="file" id="importFileInput" accept=".json,application/json" />
                  </div>
                  <div class="field">
                    <label for="importModeSelect">Mode Impor</label>
                    <select id="importModeSelect">
                      <option value="merge">Gabungkan dengan aturan saat ini</option>
                      <option value="replace">Timpa semua aturan</option>
                    </select>
                  </div>
                </div>
                <div class="field">
                  <label for="importJsonArea">Konten JSON</label>
                  <textarea id="importJsonArea" class="code-area" rows="11" placeholder='{"schemaVersion":1,"app":"bookmark-rules-extension","rules":[...]}'></textarea>
                </div>
                <p id="importError" class="error-box" role="alert" hidden></p>
                <button type="button" id="applyImportBtn" class="btn btn-primary">Validasi &amp; Impor Aturan</button>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>

    <!-- DRY-RUN SORT CONFIRMATION DIALOG -->
    <div id="previewModal" class="modal-backdrop" hidden>
      <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
        <div class="card-head">
          <div>
            <h2 id="modalTitle">Konfirmasi Perubahan Sortir</h2>
            <p id="modalSummary" class="muted"></p>
          </div>
          <button type="button" id="closeModalBtn" class="btn btn-secondary">Tutup</button>
        </div>
        <div id="modalMoveList" class="divide-list modal-scroll"></div>
        <nav id="modalMovePagination" class="pagination-bar" aria-label="Paginasi pratinjau pemindahan bookmark" hidden></nav>
        <div class="modal-footer">
          <button type="button" id="cancelModalBtn" class="btn btn-secondary">Batal</button>
          <button type="button" id="confirmSortBtn" class="btn btn-primary">Terapkan Perubahan</button>
        </div>
      </div>
    </div>

    <script type="module" src="options.js"></script>
  </body>
</html>
`;
}

export function createOptionsCss(): string {
  return `* { box-sizing: border-box; }
body {
  margin: 0;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  background: #f8fafc;
  color: #0f172a;
  font-size: 14px;
  line-height: 1.5;
}
h1, h2, h3 { margin: 0; font-weight: 600; color: #0f172a; }
h1 { font-size: 18px; }
h2 { font-size: 15px; }
p { margin: 0; }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; }
.muted { color: #64748b; font-size: 12px; }

.header {
  position: sticky;
  top: 0;
  z-index: 20;
  background: #ffffff;
  border-bottom: 1px solid #e2e8f0;
}
.header-inner {
  max-width: 1160px;
  margin: 0 auto;
  padding: 14px 24px 10px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.brand-wrap { display: flex; flex-direction: column; gap: 2px; }
.subtitle { font-size: 12px; color: #64748b; }
.header-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }

.toggle-chip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 7px 12px;
  background: #f8fafc;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
}
.tabs {
  max-width: 1160px;
  margin: 0 auto;
  padding: 0 24px;
  display: flex;
  gap: 20px;
  overflow-x: auto;
}
.tab {
  background: none;
  border: none;
  border-bottom: 2px solid transparent;
  padding: 10px 2px;
  font-size: 13px;
  font-weight: 500;
  color: #475569;
  cursor: pointer;
  white-space: nowrap;
}
.tab:hover { color: #0f172a; }
.tab.active { color: #2563eb; border-bottom-color: #2563eb; font-weight: 600; }

.container { max-width: 1160px; margin: 0 auto; padding: 24px; display: flex; flex-direction: column; gap: 20px; }
.tab-panel { display: flex; flex-direction: column; gap: 20px; }
.tab-panel[hidden] { display: none; }

.grid-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(360px, 1fr)); gap: 20px; align-items: start; }
.grid-two-wide { display: grid; grid-template-columns: minmax(0, 2fr) minmax(300px, 1fr); gap: 20px; align-items: start; }
@media (max-width: 900px) { .grid-two-wide { grid-template-columns: 1fr; } }
.stack { display: flex; flex-direction: column; gap: 20px; }

.card { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden; }
.card-head {
  padding: 14px 18px;
  border-bottom: 1px solid #e2e8f0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.form-body { padding: 18px; display: flex; flex-direction: column; gap: 14px; }
.border-top { border-top: 1px solid #e2e8f0; }

.field-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.field-row-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px; }
@media (max-width: 700px) { .field-row, .field-row-3 { grid-template-columns: 1fr; } }
.field { display: flex; flex-direction: column; gap: 5px; }
.field label, .field-label { font-size: 12px; font-weight: 500; color: #334155; }
.spaced-top { margin-top: 8px; }

input[type="text"], input[type="search"], select, textarea {
  width: 100%;
  padding: 8px 10px;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  font-size: 13px;
  background: #ffffff;
  color: #0f172a;
}
input:focus, select:focus, textarea:focus {
  outline: 2px solid #2563eb;
  outline-offset: -1px;
}
.search-input { max-width: 280px; }
.compact-select { width: auto; padding: 4px 8px; font-size: 12px; }
.code-area { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; }
.inline-form { display: flex; gap: 8px; }
.inline-form input { flex: 1; }

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 8px 14px;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 500;
  border: 1px solid transparent;
  cursor: pointer;
  white-space: nowrap;
}
.btn-primary { background: #2563eb; color: #ffffff; }
.btn-primary:hover { background: #1d4ed8; }
.btn-secondary { background: #ffffff; color: #1e293b; border-color: #cbd5e1; }
.btn-secondary:hover { background: #f1f5f9; }
.btn-danger { background: #ffffff; color: #dc2626; border-color: #fecaca; }
.btn-danger:hover { background: #fef2f2; }
.btn-sm { padding: 5px 10px; font-size: 12px; }
.btn:disabled { opacity: 0.45; cursor: not-allowed; }
.form-actions { display: flex; gap: 8px; }

.divide-list > * { border-bottom: 1px solid #e2e8f0; }
.divide-list > *:last-child { border-bottom: none; }
.list-row {
  padding: 14px 18px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.row-main { flex: 1; min-width: 220px; display: flex; flex-direction: column; gap: 3px; }
.row-title { font-weight: 600; color: #0f172a; font-size: 13px; }
.row-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.row-disabled { opacity: 0.6; background: #f8fafc; }
.row-error { border-left: 3px solid #dc2626; background: #fef2f2; }
.row-conflict { border-left: 3px solid #d97706; background: #fffbeb; }
.issue-tag-error { color: #b91c1c; font-weight: 600; font-size: 12px; }
.issue-tag-conflict { color: #b45309; font-weight: 600; font-size: 12px; }
.issue-tag-warning { color: #475569; font-weight: 600; font-size: 12px; }
.warn-box {
  padding: 10px 12px;
  border-radius: 6px;
  background: #fffbeb;
  border: 1px solid #fde68a;
  color: #92400e;
  font-size: 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.warn-box[hidden], .divide-list[hidden] { display: none; }

.settings-strip {
  padding: 12px 18px;
  background: #f8fafc;
  border-bottom: 1px solid #e2e8f0;
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  font-size: 12px;
}
.inline-check { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; }

.dup-group { padding: 14px 18px; display: flex; flex-direction: column; gap: 10px; }
.dup-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }
.dup-option {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  cursor: pointer;
}
.dup-option:hover { background: #f8fafc; }

.callout-banner {
  padding: 12px 16px;
  border-radius: 8px;
  background: #ffffff;
  border: 1px solid #bfdbfe;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.callout-banner[hidden] { display: none; }
.callout-text { font-size: 13px; color: #334155; }
.kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
  padding: 14px 18px;
}
@media (max-width: 640px) { .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.kpi-cell { display: flex; flex-direction: column; gap: 2px; }
.kpi-value { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 20px; font-weight: 700; color: #0f172a; }
.kpi-success { color: #059669; }
.kpi-accent { color: #2563eb; }

.proposal-card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.proposal-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.proposal-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 12px; }
.proposal-conf { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-weight: 600; color: #1d4ed8; }
.proposal-clean { font-weight: 600; color: #047857; }
.proposal-warn { font-weight: 600; color: #b45309; }
.proposal-fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 10px;
  padding-top: 10px;
  border-top: 1px solid #f1f5f9;
}
.sample-box {
  padding: 10px 12px;
  border-radius: 6px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: #334155;
}
.filter-tabs {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px;
  background: #e2e8f0;
  border-radius: 6px;
}
.filter-btn {
  border: none;
  background: transparent;
  color: #475569;
  font-size: 12px;
  font-weight: 500;
  padding: 5px 10px;
  border-radius: 5px;
  cursor: pointer;
  white-space: nowrap;
}
.filter-btn:hover { color: #0f172a; }
.filter-btn.active { background: #ffffff; color: #0f172a; font-weight: 600; }

.meta-strip {
  padding: 10px 18px;
  border-bottom: 1px solid #e2e8f0;
  background: #ffffff;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 12px;
}
.meta-strip[hidden] { display: none; }

.pagination-bar {
  padding: 12px 18px;
  border-top: 1px solid #e2e8f0;
  background: #f8fafc;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.pagination-bar[hidden] { display: none; }
.pagination-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.page-btn {
  min-width: 30px;
  padding: 5px 9px;
  border-radius: 6px;
  border: 1px solid #cbd5e1;
  background: #ffffff;
  color: #334155;
  font-size: 12px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  cursor: pointer;
}
.page-btn:hover:not(:disabled) { background: #f1f5f9; }
.page-btn.active { background: #2563eb; border-color: #2563eb; color: #ffffff; font-weight: 600; }
.page-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.page-ellipsis { padding: 0 4px; color: #94a3b8; font-size: 12px; user-select: none; }

.notice {
  padding: 10px 14px;
  border-radius: 6px;
  background: #ecfdf5;
  border: 1px solid #a7f3d0;
  color: #065f46;
  font-size: 13px;
  font-weight: 500;
}
.notice.notice-error {
  background: #fef2f2;
  border-color: #fecaca;
  color: #b91c1c;
}
.error-box {
  padding: 10px 12px;
  border-radius: 6px;
  background: #fef2f2;
  border: 1px solid #fecaca;
  color: #b91c1c;
  font-size: 12px;
}
.info-box {
  padding: 12px;
  border-radius: 6px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  font-size: 12px;
  color: #334155;
}
.empty-state { padding: 28px 18px; text-align: center; color: #64748b; font-size: 13px; }

.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 50;
  background: rgba(15, 23, 42, 0.45);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}
.modal-backdrop[hidden] { display: none; }
.modal-card {
  width: 100%;
  max-width: 720px;
  max-height: 85vh;
  background: #ffffff;
  border-radius: 8px;
  border: 1px solid #cbd5e1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.modal-scroll { overflow-y: auto; flex: 1; }
.modal-footer {
  padding: 14px 18px;
  border-top: 1px solid #e2e8f0;
  background: #f8fafc;
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.move-item { display: flex; align-items: flex-start; gap: 10px; padding: 12px 18px; cursor: pointer; }
.move-item:hover { background: #f8fafc; }
`;
}

export function createOptionsJs(): string {
  return `// Bookmark Rules — Full Options Page Controller (100% Local, MV3 CSP Compliant)
import { DEFAULT_EXTENSION_CONFIG } from './default-rules.js';
import {
  analyzeNaturalFolders,
  buildPageTokens,
  findDuplicateGroups,
  isAlreadyInTargetFolder,
  matchAllRules,
  matchRule,
  paginateList,
  sanitizeImportedPayload,
  validateDraftRule,
  validateRuleset,
} from './rules-engine.js';

const STORAGE_KEYS = [
  'bookmark_rules_list',
  'bookmark_rules_settings',
  'bookmark_rules_aliases',
  'bookmark_rules_categories',
  'bookmark_rules_tags',
  'bookmark_rules_metadata',
];

const state = {
  rules: [],
  settings: {
    autoSortOnCreate: false,
    confirmBeforeManualSort: true,
    stripTrackingParams: true,
    minPathSegmentsForCrossDomain: 2,
  },
  aliases: [],
  categories: ['Kerja', 'Riset', 'Baca Nanti'],
  tags: ['penting', 'baca-nanti', 'referensi'],
  metadata: {}, // { [bookmarkId]: { tags: string[], category: string } }
  bookmarks: [],
  folders: [],
  folderMap: new Map(),
  pendingMoves: [],
  rulesPage: 1,
  rulesPageSize: 10,
  bookmarksPage: 1,
  bookmarksPageSize: 25,
  modalMovePage: 1,
  modalMovePageSize: 15,
  dupFilter: 'all',
  dupPage: 1,
  dupPageSize: 10,
  analyzerPage: 1,
  analyzerPageSize: 10,
  analyzerOverrides: {},
  cleanProposals: [],
};

const el = {
  notice: document.getElementById('globalNotice'),
  autoSortToggle: document.getElementById('autoSortHeaderToggle'),
  runPreviewBtn: document.getElementById('runPreviewBtn'),
  tabs: Array.from(document.querySelectorAll('.tab')),
  analyzerTabBtn: document.getElementById('analyzerTabBtn'),
  duplicatesTabBtn: document.getElementById('duplicatesTabBtn'),
  panels: {
    rules: document.getElementById('panel-rules'),
    analyzer: document.getElementById('panel-analyzer'),
    bookmarks: document.getElementById('panel-bookmarks'),
    duplicates: document.getElementById('panel-duplicates'),
    io: document.getElementById('panel-io'),
  },
  validationTitle: document.getElementById('validationTitle'),
  validationSubtitle: document.getElementById('validationSubtitle'),
  validationSummaryCounts: document.getElementById('validationSummaryCounts'),
  validationIssuesList: document.getElementById('validationIssuesList'),
  analyzerCallout: document.getElementById('analyzerCallout'),
  analyzerCalloutText: document.getElementById('analyzerCalloutText'),
  openAnalyzerFromCalloutBtn: document.getElementById('openAnalyzerFromCalloutBtn'),
  promoteAllAnalyzerBtn: document.getElementById('promoteAllAnalyzerBtn'),
  rescanAnalyzerBtn: document.getElementById('rescanAnalyzerBtn'),
  analyzerFoldersCount: document.getElementById('analyzerFoldersCount'),
  analyzerCoveredCount: document.getElementById('analyzerCoveredCount'),
  analyzerProposalsCount: document.getElementById('analyzerProposalsCount'),
  analyzerSkippedCount: document.getElementById('analyzerSkippedCount'),
  analyzerMetaBar: document.getElementById('analyzerMetaBar'),
  analyzerRangeText: document.getElementById('analyzerRangeText'),
  analyzerPageSizeSelect: document.getElementById('analyzerPageSizeSelect'),
  analyzerProposalsList: document.getElementById('analyzerProposalsList'),
  analyzerPagination: document.getElementById('analyzerPagination'),
  rulesCountLabel: document.getElementById('rulesCountLabel'),
  rulesMetaBar: document.getElementById('rulesMetaBar'),
  rulesRangeText: document.getElementById('rulesRangeText'),
  rulesPageSizeSelect: document.getElementById('rulesPageSizeSelect'),
  rulesList: document.getElementById('rulesList'),
  rulesPagination: document.getElementById('rulesPagination'),
  ruleForm: document.getElementById('ruleForm'),
  ruleFormHeading: document.getElementById('ruleFormHeading'),
  editRuleId: document.getElementById('editRuleId'),
  ruleName: document.getElementById('ruleName'),
  ruleTarget: document.getElementById('ruleTarget'),
  ruleDomain: document.getElementById('ruleDomain'),
  rulePath: document.getElementById('rulePath'),
  rulePathMode: document.getElementById('rulePathMode'),
  ruleTitleKw: document.getElementById('ruleTitleKw'),
  ruleMatchTags: document.getElementById('ruleMatchTags'),
  ruleMatchCategory: document.getElementById('ruleMatchCategory'),
  ruleAssignTags: document.getElementById('ruleAssignTags'),
  ruleAssignCategory: document.getElementById('ruleAssignCategory'),
  ruleDraftPreview: document.getElementById('ruleDraftPreview'),
  ruleFormError: document.getElementById('ruleFormError'),
  cancelEditRuleBtn: document.getElementById('cancelEditRuleBtn'),
  testerUrl: document.getElementById('testerUrl'),
  testerTitle: document.getElementById('testerTitle'),
  testerTag: document.getElementById('testerTag'),
  testerResult: document.getElementById('testerResult'),
  categoriesText: document.getElementById('categoriesText'),
  tagsText: document.getElementById('tagsText'),
  addCategoryForm: document.getElementById('addCategoryForm'),
  newCategoryInput: document.getElementById('newCategoryInput'),
  addTagForm: document.getElementById('addTagForm'),
  newTagInput: document.getElementById('newTagInput'),
  bookmarkSearchInput: document.getElementById('bookmarkSearchInput'),
  bookmarksMetaBar: document.getElementById('bookmarksMetaBar'),
  bookmarksRangeText: document.getElementById('bookmarksRangeText'),
  bookmarksPageSizeSelect: document.getElementById('bookmarksPageSizeSelect'),
  bookmarksList: document.getElementById('bookmarksList'),
  bookmarksPagination: document.getElementById('bookmarksPagination'),
  rescanDuplicatesBtn: document.getElementById('rescanDuplicatesBtn'),
  dupFilterButtons: Array.from(document.querySelectorAll('[data-dup-filter]')),
  dupFilterAll: document.getElementById('dupFilterAll'),
  dupFilterCross: document.getElementById('dupFilterCross'),
  dupFilterExact: document.getElementById('dupFilterExact'),
  stripTrackingToggle: document.getElementById('stripTrackingToggle'),
  minSegmentsSelect: document.getElementById('minSegmentsSelect'),
  duplicatesMetaBar: document.getElementById('duplicatesMetaBar'),
  duplicatesRangeText: document.getElementById('duplicatesRangeText'),
  dupPageSizeSelect: document.getElementById('dupPageSizeSelect'),
  duplicatesList: document.getElementById('duplicatesList'),
  duplicatesPagination: document.getElementById('duplicatesPagination'),
  aliasesList: document.getElementById('aliasesList'),
  addAliasForm: document.getElementById('addAliasForm'),
  aliasFromInput: document.getElementById('aliasFromInput'),
  aliasToInput: document.getElementById('aliasToInput'),
  aliasNoteInput: document.getElementById('aliasNoteInput'),
  exportJsonArea: document.getElementById('exportJsonArea'),
  downloadJsonBtn: document.getElementById('downloadJsonBtn'),
  importFileInput: document.getElementById('importFileInput'),
  importModeSelect: document.getElementById('importModeSelect'),
  importJsonArea: document.getElementById('importJsonArea'),
  importError: document.getElementById('importError'),
  applyImportBtn: document.getElementById('applyImportBtn'),
  previewModal: document.getElementById('previewModal'),
  modalSummary: document.getElementById('modalSummary'),
  modalMoveList: document.getElementById('modalMoveList'),
  modalMovePagination: document.getElementById('modalMovePagination'),
  closeModalBtn: document.getElementById('closeModalBtn'),
  cancelModalBtn: document.getElementById('cancelModalBtn'),
  confirmSortBtn: document.getElementById('confirmSortBtn'),
};

let isSavingConfig = false;
let isBusyOperation = false;

function showNotice(message, isError = false) {
  el.notice.textContent = message;
  el.notice.className = isError ? 'notice notice-error' : 'notice';
  el.notice.hidden = false;
}

function normalizeFolderPath(raw) {
  return String(raw || '').split('/').map((s) => s.trim()).filter(Boolean).join(' / ');
}

function parseCsvTags(raw) {
  return Array.from(
    new Set(
      String(raw || '')
        .split(',')
        .map((t) => t.trim().replace(/^#/, '').toLowerCase())
        .filter(Boolean)
    )
  );
}

// Hanya menulis konfigurasi aturan/tag/kategori/pengaturan tanpa menimpa bookmark_rules_metadata dari background/popup
async function persistAll() {
  isSavingConfig = true;
  try {
    await chrome.storage.local.set({
      bookmark_rules_list: state.rules,
      bookmark_rules_settings: state.settings,
      bookmark_rules_aliases: state.aliases,
      bookmark_rules_categories: state.categories,
      bookmark_rules_tags: state.tags,
    });
    renderExportJson();
    return true;
  } catch (err) {
    showNotice(
      'Gagal menyimpan perubahan ke penyimpanan lokal: ' + (err?.message || 'kuota penuh atau izin tertunda.'),
      true
    );
    return false;
  } finally {
    isSavingConfig = false;
  }
}

// Membaca metadata terbaru sebelum menyimpan 1 bookmark agar tidak menimpa perubahan paralel dari background.js/popup.js
async function persistBookmarkMetadataEntry(bookmarkId, tags, category) {
  isSavingConfig = true;
  try {
    const stored = await chrome.storage.local.get(['bookmark_rules_metadata', 'bookmark_rules_tags']);
    const latestMeta =
      stored.bookmark_rules_metadata && typeof stored.bookmark_rules_metadata === 'object'
        ? { ...stored.bookmark_rules_metadata }
        : {};
    latestMeta[String(bookmarkId)] = { tags, category };
    const mergedKnownTags = Array.from(
      new Set([...(Array.isArray(stored.bookmark_rules_tags) ? stored.bookmark_rules_tags : []), ...state.tags, ...tags])
    );
    state.metadata = latestMeta;
    state.tags = mergedKnownTags;
    await chrome.storage.local.set({
      bookmark_rules_metadata: latestMeta,
      bookmark_rules_tags: mergedKnownTags,
    });
    renderExportJson();
    return true;
  } catch (err) {
    showNotice('Gagal menyimpan label bookmark: ' + (err?.message || 'kesalahan penyimpanan lokal.'), true);
    return false;
  } finally {
    isSavingConfig = false;
  }
}

async function loadBookmarksFromBrowser() {
  const [tree, metaStore] = await Promise.all([
    chrome.bookmarks.getTree(),
    chrome.storage.local.get(['bookmark_rules_metadata']),
  ]);
  if (metaStore.bookmark_rules_metadata && typeof metaStore.bookmark_rules_metadata === 'object') {
    state.metadata = metaStore.bookmark_rules_metadata;
  }

  const bookmarks = [];
  const folders = [];
  const folderMap = new Map();

  function walk(nodes, parentPath) {
    for (const node of nodes) {
      if (!node || typeof node !== 'object') continue;
      if (node.url) {
        if (node.unmodifiable) continue;
        const meta = state.metadata[node.id] || { tags: [], category: '' };
        bookmarks.push({
          id: node.id,
          parentId: node.parentId,
          title: node.title || node.url,
          url: node.url,
          folderPath: parentPath || 'Bookmarks',
          tags: Array.isArray(meta.tags) ? meta.tags : [],
          category: typeof meta.category === 'string' ? meta.category : '',
        });
      } else {
        const nextPath = node.title
          ? (parentPath ? parentPath + ' / ' + node.title : node.title)
          : parentPath;
        folderMap.set(node.id, nextPath || 'Bookmarks');
        if (node.title && !node.unmodifiable) {
          folders.push({
            id: node.id,
            parentId: node.parentId || null,
            name: node.title,
            path: nextPath || node.title,
          });
        }
        if (Array.isArray(node.children)) {
          walk(node.children, nextPath);
        }
      }
    }
  }

  walk(tree, '');
  state.bookmarks = bookmarks;
  state.folders = folders;
  state.folderMap = folderMap;
}

async function loadInitialData() {
  try {
    const stored = await chrome.storage.local.get(STORAGE_KEYS);

    if (!Array.isArray(stored.bookmark_rules_list)) {
      try {
        const defaults = DEFAULT_EXTENSION_CONFIG || {};
        state.rules = Array.isArray(defaults.rules) ? defaults.rules : [];
        state.aliases = Array.isArray(defaults.domainAliases) ? defaults.domainAliases : [];
        if (Array.isArray(defaults.categories)) state.categories = defaults.categories;
        if (Array.isArray(defaults.tags)) state.tags = defaults.tags;
        if (defaults.settings) state.settings = { ...state.settings, ...defaults.settings };
        await persistAll();
      } catch {
        state.rules = [];
      }
    } else {
      state.rules = stored.bookmark_rules_list;
      if (stored.bookmark_rules_settings) state.settings = { ...state.settings, ...stored.bookmark_rules_settings };
      if (Array.isArray(stored.bookmark_rules_aliases)) state.aliases = stored.bookmark_rules_aliases;
      if (Array.isArray(stored.bookmark_rules_categories)) state.categories = stored.bookmark_rules_categories;
      if (Array.isArray(stored.bookmark_rules_tags)) state.tags = stored.bookmark_rules_tags;
      if (stored.bookmark_rules_metadata && typeof stored.bookmark_rules_metadata === 'object') {
        state.metadata = stored.bookmark_rules_metadata;
      }
    }

    await loadBookmarksFromBrowser();
    renderAll();

    const hashTab = window.location.hash.replace('#', '');
    if (hashTab && el.panels[hashTab]) {
      switchTab(hashTab);
    }
  } catch (err) {
    showNotice('Gagal memuat data awal ekstensi: ' + (err?.message || 'coba muat ulang halaman.'), true);
  }
}

// Sinkronisasi langsung bila popup atau service worker mengubah pengaturan/metadata saat tab Opsi terbuka
if (chrome.storage?.onChanged && typeof chrome.storage.onChanged.addListener === 'function') {
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local' || isSavingConfig) return;
    let shouldReloadBookmarks = false;
    let shouldRenderRules = false;
    let shouldRenderMeta = false;
    let shouldRenderDups = false;

    if (changes.bookmark_rules_list && Array.isArray(changes.bookmark_rules_list.newValue)) {
      state.rules = changes.bookmark_rules_list.newValue;
      shouldRenderRules = true;
    }
    if (changes.bookmark_rules_settings && changes.bookmark_rules_settings.newValue) {
      state.settings = { ...state.settings, ...changes.bookmark_rules_settings.newValue };
      el.autoSortToggle.checked = Boolean(state.settings.autoSortOnCreate);
      shouldRenderDups = true;
    }
    if (changes.bookmark_rules_aliases && Array.isArray(changes.bookmark_rules_aliases.newValue)) {
      state.aliases = changes.bookmark_rules_aliases.newValue;
      shouldRenderDups = true;
    }
    if (changes.bookmark_rules_categories && Array.isArray(changes.bookmark_rules_categories.newValue)) {
      state.categories = changes.bookmark_rules_categories.newValue;
      shouldRenderMeta = true;
    }
    if (changes.bookmark_rules_tags && Array.isArray(changes.bookmark_rules_tags.newValue)) {
      state.tags = changes.bookmark_rules_tags.newValue;
      shouldRenderMeta = true;
    }
    if (changes.bookmark_rules_metadata && changes.bookmark_rules_metadata.newValue) {
      state.metadata = changes.bookmark_rules_metadata.newValue;
      shouldReloadBookmarks = true;
    }

    if (shouldRenderMeta) renderCategorySelects();
    if (shouldRenderRules) renderRules();
    if (shouldReloadBookmarks) {
      loadBookmarksFromBrowser()
        .then(() => {
          renderBookmarks();
          renderAnalyzer();
          renderDuplicates();
        })
        .catch(() => {});
    } else if (shouldRenderDups) {
      renderAliases();
      renderDuplicates();
    }
    if (shouldRenderRules || shouldRenderMeta || shouldRenderDups) {
      renderExportJson();
    }
  });
}

function switchTab(tabName) {
  for (const btn of el.tabs) {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  }
  for (const [key, panel] of Object.entries(el.panels)) {
    panel.hidden = key !== tabName;
  }
}

function renderCategorySelects() {
  const selects = [
    { node: el.ruleMatchCategory, emptyLabel: 'Apa saja' },
    { node: el.ruleAssignCategory, emptyLabel: 'Biarkan seperti semula' },
  ];
  for (const item of selects) {
    const currentVal = item.node.value;
    item.node.replaceChildren();
    const defOpt = document.createElement('option');
    defOpt.value = '';
    defOpt.textContent = item.emptyLabel;
    item.node.appendChild(defOpt);
    for (const cat of state.categories) {
      const opt = document.createElement('option');
      opt.value = cat;
      opt.textContent = cat;
      item.node.appendChild(opt);
    }
    item.node.value = currentVal;
  }
  el.categoriesText.textContent = state.categories.join(' · ') || 'Belum ada kategori';
  el.tagsText.textContent = state.tags.map((t) => '#' + t).join(' · ') || 'Belum ada tag';
}

async function moveRuleAbove(ruleId, targetRuleId) {
  const ordered = [...state.rules].sort((a, b) => (a.priority ?? 999) - (b.priority ?? 999));
  const fromIdx = ordered.findIndex((r) => r.id === ruleId);
  const targetIdx = ordered.findIndex((r) => r.id === targetRuleId);
  if (fromIdx < 0 || targetIdx < 0 || fromIdx <= targetIdx) return;
  const [moved] = ordered.splice(fromIdx, 1);
  ordered.splice(targetIdx, 0, moved);
  state.rules = ordered.map((r, i) => ({ ...r, priority: i + 1 }));
  await persistAll();
  renderRules();
}

async function normalizePriorities() {
  const ordered = [...state.rules].sort((a, b) => (a.priority ?? 999) - (b.priority ?? 999));
  state.rules = ordered.map((r, i) => ({ ...r, priority: i + 1 }));
  await persistAll();
  renderRules();
}

function renderValidationSummary(report) {
  el.validationSummaryCounts.textContent =
    report.errorCount + ' Error · ' + report.conflictCount + ' Konflik · ' + report.warningCount + ' Peringatan';

  if (report.isHealthy) {
    el.validationTitle.textContent = 'Validasi Otomatis: Semua Aturan Valid & Bebas Konflik';
    el.validationSubtitle.textContent =
      'Memeriksa ' + state.rules.length + ' aturan secara real-time — pola domain, path, dan prioritas bersih.';
    el.validationIssuesList.hidden = true;
    el.validationIssuesList.replaceChildren();
    return;
  }

  el.validationTitle.textContent = 'Validasi Otomatis: Ditemukan Masalah atau Konflik Aturan';
  el.validationSubtitle.textContent =
    'Selesaikan konflik di bawah ini agar tidak ada aturan yang tertutup atau salah sasaran.';
  el.validationIssuesList.hidden = false;
  el.validationIssuesList.replaceChildren();

  for (const issue of report.issues) {
    const row = document.createElement('div');
    row.className = 'list-row';
    const main = document.createElement('div');
    main.className = 'row-main';

    const head = document.createElement('div');
    const sevSpan = document.createElement('span');
    sevSpan.className =
      issue.severity === 'error'
        ? 'issue-tag-error'
        : issue.severity === 'conflict'
          ? 'issue-tag-conflict'
          : 'issue-tag-warning';
    sevSpan.textContent =
      (issue.severity === 'error' ? '[Error] ' : issue.severity === 'conflict' ? '[Konflik] ' : '[Peringatan] ') +
      issue.ruleName + ' — ' + issue.title;
    head.appendChild(sevSpan);

    const msg = document.createElement('p');
    msg.className = 'muted';
    msg.textContent = issue.message + ' Saran: ' + issue.suggestion;
    main.append(head, msg);
    row.appendChild(main);

    if (issue.suggestedAction) {
      const fixBtn = document.createElement('button');
      fixBtn.type = 'button';
      fixBtn.className = 'btn btn-secondary btn-sm';
      fixBtn.textContent =
        issue.suggestedAction === 'move_above_related'
          ? 'Naikkan di Atas Konflik'
          : issue.suggestedAction === 'fix_priority'
            ? 'Rapikan Prioritas'
            : 'Nonaktifkan';
      fixBtn.addEventListener('click', async () => {
        if (issue.suggestedAction === 'move_above_related' && issue.relatedRuleId) {
          await moveRuleAbove(issue.ruleId, issue.relatedRuleId);
          showNotice('Prioritas "' + issue.ruleName + '" dinaikkan untuk menyelesaikan konflik.');
        } else if (issue.suggestedAction === 'fix_priority') {
          await normalizePriorities();
          showNotice('Nomor prioritas aturan dirapikan.');
        } else if (issue.suggestedAction === 'disable_rule') {
          state.rules = state.rules.map((r) => (r.id === issue.ruleId ? { ...r, enabled: false } : r));
          await persistAll();
          renderRules();
          showNotice('Aturan "' + issue.ruleName + '" dinonaktifkan.');
        }
      });
      row.appendChild(fixBtn);
    }

    el.validationIssuesList.appendChild(row);
  }
}

function getDraftIssues() {
  const domainPattern = el.ruleDomain.value.trim();
  const pathPattern = el.rulePath.value.trim();
  const titleKeyword = el.ruleTitleKw.value.trim();
  const matchTags = parseCsvTags(el.ruleMatchTags.value);
  const matchCategory = el.ruleMatchCategory.value;
  if (!domainPattern && !pathPattern && !titleKeyword && matchTags.length === 0 && !matchCategory) {
    return [];
  }
  const editId = el.editRuleId.value;
  const existing = editId ? state.rules.find((r) => r.id === editId) : null;
  const draft = {
    id: editId || '__draft__',
    name: el.ruleName.value.trim() || 'Aturan Baru',
    enabled: existing ? Boolean(existing.enabled) : true,
    priority: existing ? existing.priority : state.rules.length + 1,
    domainPattern,
    pathPattern,
    pathMatchType: el.rulePathMode.value,
    titleKeyword,
    matchTags,
    matchCategory,
    targetFolderPath: normalizeFolderPath(el.ruleTarget.value) || 'Folder Baru',
    assignTags: [],
    assignCategory: el.ruleAssignCategory.value,
  };
  return validateDraftRule(draft, state.rules).filter(
    (iss) => iss.code !== 'missing_name' && iss.code !== 'missing_target'
  );
}

function renderDraftPreview() {
  const issues = getDraftIssues();
  el.ruleDraftPreview.replaceChildren();
  if (issues.length === 0) {
    el.ruleDraftPreview.hidden = true;
    return;
  }
  const hasErr = issues.some((i) => i.severity === 'error');
  el.ruleDraftPreview.className = hasErr ? 'error-box' : 'warn-box';
  const heading = document.createElement('strong');
  heading.textContent = 'Pratinjau Validasi Otomatis (' + issues.length + ' temuan):';
  el.ruleDraftPreview.appendChild(heading);
  for (const iss of issues) {
    const p = document.createElement('p');
    p.textContent = '· ' + iss.title + ': ' + iss.message;
    el.ruleDraftPreview.appendChild(p);
  }
  el.ruleDraftPreview.hidden = false;
}

function renderRules() {
  const ordered = [...state.rules].sort((a, b) => (a.priority ?? 999) - (b.priority ?? 999));
  const report = validateRuleset(ordered);
  renderValidationSummary(report);

  const activeCount = ordered.filter((r) => r.enabled).length;
  el.rulesCountLabel.textContent = activeCount + ' aktif / ' + ordered.length + ' total';
  el.rulesPageSizeSelect.value = String(state.rulesPageSize);
  el.rulesList.replaceChildren();

  if (ordered.length === 0) {
    el.rulesMetaBar.hidden = true;
    el.rulesPagination.hidden = true;
    const empty = document.createElement('p');
    empty.className = 'empty-state';
    empty.textContent = 'Belum ada aturan sortir. Tambahkan aturan pertama Anda di formulir bawah.';
    el.rulesList.appendChild(empty);
    renderLiveTester();
    renderDraftPreview();
    return;
  }

  const page = paginateList(ordered, state.rulesPage, state.rulesPageSize);
  state.rulesPage = page.currentPage;
  el.rulesMetaBar.hidden = false;
  el.rulesRangeText.textContent =
    'Menampilkan ' + page.startIndex + '–' + page.endIndex + ' dari ' + page.totalItems + ' aturan';

  page.items.forEach((rule, localIndex) => {
    const globalIndex = (page.currentPage - 1) * page.pageSize + localIndex;
    const ruleIssues = report.issuesByRuleId[rule.id] || [];
    const hasErr = ruleIssues.some((i) => i.severity === 'error');
    const hasConflict = ruleIssues.some((i) => i.severity === 'conflict');

    const row = document.createElement('div');
    row.className =
      'list-row' +
      (hasErr ? ' row-error' : hasConflict ? ' row-conflict' : rule.enabled ? '' : ' row-disabled');

    const main = document.createElement('div');
    main.className = 'row-main';

    const title = document.createElement('div');
    title.className = 'row-title';
    title.textContent =
      '#' + (globalIndex + 1) + '  ' + rule.name +
      (rule.enabled ? '' : ' (Nonaktif)') +
      (hasErr ? ' · Perlu Perbaikan' : hasConflict ? ' · Konflik Terdeteksi' : '');
    main.appendChild(title);

    const conds = [];
    if (rule.domainPattern) conds.push('Domain: ' + rule.domainPattern);
    if (rule.pathPattern) conds.push('Path (' + (rule.pathMatchType || 'contains') + '): ' + rule.pathPattern);
    if (rule.titleKeyword) conds.push('Judul: ' + rule.titleKeyword);
    if (Array.isArray(rule.matchTags) && rule.matchTags.length) {
      conds.push('Tag: ' + rule.matchTags.map((t) => '#' + t).join(', '));
    }
    if (rule.matchCategory) conds.push('Kategori: ' + rule.matchCategory);

    const condLine = document.createElement('p');
    condLine.className = 'mono muted';
    condLine.textContent = conds.join(' · ') || 'Tanpa kondisi pencocokan';
    main.appendChild(condLine);

    const targetLine = document.createElement('p');
    targetLine.className = 'muted';
    let targetText = 'Folder tujuan: ' + rule.targetFolderPath;
    if (Array.isArray(rule.assignTags) && rule.assignTags.length) {
      targetText += ' · Auto-tag: ' + rule.assignTags.map((t) => '#' + t).join(', ');
    }
    if (rule.assignCategory) targetText += ' · Kategori: ' + rule.assignCategory;
    targetLine.textContent = targetText;
    main.appendChild(targetLine);

    for (const iss of ruleIssues) {
      const issLine = document.createElement('p');
      issLine.className =
        iss.severity === 'error'
          ? 'issue-tag-error'
          : iss.severity === 'conflict'
            ? 'issue-tag-conflict'
            : 'issue-tag-warning';
      issLine.textContent = iss.title + ': ' + iss.message;
      main.appendChild(issLine);
    }

    const actions = document.createElement('div');
    actions.className = 'row-actions';

    const toggleLabel = document.createElement('label');
    toggleLabel.className = 'inline-check';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = Boolean(rule.enabled);
    checkbox.addEventListener('change', async () => {
      rule.enabled = checkbox.checked;
      await persistAll();
      renderRules();
      renderAnalyzer();
    });
    const toggleSpan = document.createElement('span');
    toggleSpan.textContent = 'Aktif';
    toggleLabel.append(checkbox, toggleSpan);
    actions.appendChild(toggleLabel);

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn btn-secondary btn-sm';
    editBtn.textContent = 'Ubah';
    editBtn.addEventListener('click', () => startEditRule(rule));
    actions.appendChild(editBtn);

    const upBtn = document.createElement('button');
    upBtn.type = 'button';
    upBtn.className = 'btn btn-secondary btn-sm';
    upBtn.textContent = 'Naik';
    upBtn.disabled = globalIndex === 0;
    upBtn.addEventListener('click', () => moveRulePriority(rule.id, -1));
    actions.appendChild(upBtn);

    const downBtn = document.createElement('button');
    downBtn.type = 'button';
    downBtn.className = 'btn btn-secondary btn-sm';
    downBtn.textContent = 'Turun';
    downBtn.disabled = globalIndex === ordered.length - 1;
    downBtn.addEventListener('click', () => moveRulePriority(rule.id, 1));
    actions.appendChild(downBtn);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-danger btn-sm';
    delBtn.textContent = 'Hapus';
    delBtn.addEventListener('click', async () => {
      state.rules = state.rules.filter((r) => r.id !== rule.id);
      await persistAll();
      renderRules();
      renderAnalyzer();
      showNotice('Aturan "' + rule.name + '" dihapus.');
    });
    actions.appendChild(delBtn);

    row.append(main, actions);
    el.rulesList.appendChild(row);
  });

  renderPaginationNav(el.rulesPagination, page, 'aturan', (nextPage) => {
    state.rulesPage = nextPage;
    renderRules();
    el.rulesMetaBar.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });

  renderLiveTester();
  renderDraftPreview();
}

function startEditRule(rule) {
  el.editRuleId.value = rule.id;
  el.ruleFormHeading.textContent = 'Ubah Aturan: ' + rule.name;
  el.ruleName.value = rule.name || '';
  el.ruleTarget.value = rule.targetFolderPath || '';
  el.ruleDomain.value = rule.domainPattern || '';
  el.rulePath.value = rule.pathPattern || '';
  el.rulePathMode.value = rule.pathMatchType || 'contains';
  el.ruleTitleKw.value = rule.titleKeyword || '';
  el.ruleMatchTags.value = Array.isArray(rule.matchTags) ? rule.matchTags.join(', ') : '';
  el.ruleMatchCategory.value = rule.matchCategory || '';
  el.ruleAssignTags.value = Array.isArray(rule.assignTags) ? rule.assignTags.join(', ') : '';
  el.ruleAssignCategory.value = rule.assignCategory || '';
  el.cancelEditRuleBtn.hidden = false;
  renderDraftPreview();
  el.ruleName.focus();
}

function resetRuleForm() {
  el.editRuleId.value = '';
  el.ruleFormHeading.textContent = 'Tambah Aturan Baru';
  el.ruleForm.reset();
  el.ruleFormError.hidden = true;
  el.ruleDraftPreview.hidden = true;
  el.cancelEditRuleBtn.hidden = true;
}

async function moveRulePriority(ruleId, delta) {
  const ordered = [...state.rules].sort((a, b) => (a.priority ?? 999) - (b.priority ?? 999));
  const idx = ordered.findIndex((r) => r.id === ruleId);
  const swapIdx = idx + delta;
  if (idx < 0 || swapIdx < 0 || swapIdx >= ordered.length) return;
  [ordered[idx], ordered[swapIdx]] = [ordered[swapIdx], ordered[idx]];
  state.rules = ordered.map((r, i) => ({ ...r, priority: i + 1 }));
  state.rulesPage = Math.floor(swapIdx / state.rulesPageSize) + 1;
  await persistAll();
  renderRules();
}

function renderLiveTester() {
  const sample = {
    title: el.testerTitle.value,
    url: el.testerUrl.value,
    tags: parseCsvTags(el.testerTag.value),
    category: '',
  };
  const allMatches = matchAllRules(sample, state.rules);
  el.testerResult.replaceChildren();
  if (allMatches.length > 0) {
    const winner = allMatches[0];
    const p1 = document.createElement('p');
    p1.textContent =
      'Aturan terpilih: "' + winner.name + '" → Folder tujuan: ' + winner.targetFolderPath;
    el.testerResult.appendChild(p1);
    if (allMatches.length > 1) {
      const p2 = document.createElement('p');
      p2.className = 'issue-tag-conflict';
      p2.textContent =
        'Juga cocok dengan ' + (allMatches.length - 1) + ' aturan lain (dilewati): ' +
        allMatches.slice(1).map((m) => m.name + ' → ' + m.targetFolderPath).join(', ');
      el.testerResult.appendChild(p2);
    }
  } else {
    el.testerResult.textContent = 'Belum ada aturan aktif yang cocok dengan URL ini.';
  }
}

function renderBookmarks() {
  const query = el.bookmarkSearchInput.value.trim().toLowerCase();
  const filtered = state.bookmarks.filter((bm) => {
    if (!query) return true;
    return (
      bm.title.toLowerCase().includes(query) ||
      bm.url.toLowerCase().includes(query) ||
      bm.tags.some((t) => t.includes(query)) ||
      bm.category.toLowerCase().includes(query)
    );
  });

  el.bookmarksPageSizeSelect.value = String(state.bookmarksPageSize);
  el.bookmarksList.replaceChildren();
  if (filtered.length === 0) {
    el.bookmarksMetaBar.hidden = true;
    el.bookmarksPagination.hidden = true;
    const empty = document.createElement('p');
    empty.className = 'empty-state';
    empty.textContent = 'Tidak ada bookmark yang cocok.';
    el.bookmarksList.appendChild(empty);
    return;
  }

  const page = paginateList(filtered, state.bookmarksPage, state.bookmarksPageSize);
  state.bookmarksPage = page.currentPage;
  el.bookmarksMetaBar.hidden = false;
  el.bookmarksRangeText.textContent =
    'Menampilkan ' + page.startIndex + '–' + page.endIndex + ' dari ' + page.totalItems + ' bookmark';

  for (const bm of page.items) {
    const row = document.createElement('div');
    row.className = 'list-row';

    const main = document.createElement('div');
    main.className = 'row-main';
    const title = document.createElement('div');
    title.className = 'row-title';
    title.textContent = bm.title;
    const urlLine = document.createElement('p');
    urlLine.className = 'mono muted';
    urlLine.textContent = bm.url;
    const folderLine = document.createElement('p');
    folderLine.className = 'muted';
    folderLine.textContent = 'Folder: ' + bm.folderPath;
    main.append(title, urlLine, folderLine);

    const controls = document.createElement('div');
    controls.className = 'row-actions';

    const catSelect = document.createElement('select');
    catSelect.className = 'compact-select';
    const noneOpt = document.createElement('option');
    noneOpt.value = '';
    noneOpt.textContent = 'Kategori...';
    catSelect.appendChild(noneOpt);
    for (const c of state.categories) {
      const opt = document.createElement('option');
      opt.value = c;
      opt.textContent = c;
      catSelect.appendChild(opt);
    }
    catSelect.value = bm.category;

    const tagsInput = document.createElement('input');
    tagsInput.type = 'text';
    tagsInput.style.width = '150px';
    tagsInput.placeholder = 'tag1, tag2';
    tagsInput.value = bm.tags.join(', ');

    const saveMetaBtn = document.createElement('button');
    saveMetaBtn.type = 'button';
    saveMetaBtn.className = 'btn btn-secondary btn-sm';
    saveMetaBtn.textContent = 'Simpan Label';
    saveMetaBtn.addEventListener('click', async () => {
      saveMetaBtn.disabled = true;
      try {
        const nextTags = parseCsvTags(tagsInput.value);
        const nextCat = catSelect.value;
        bm.tags = nextTags;
        bm.category = nextCat;
        const ok = await persistBookmarkMetadataEntry(bm.id, nextTags, nextCat);
        if (ok) {
          renderCategorySelects();
          renderAnalyzer();
          showNotice('Tag & kategori untuk "' + bm.title + '" tersimpan lokal.');
        }
      } finally {
        saveMetaBtn.disabled = false;
      }
    });

    controls.append(catSelect, tagsInput, saveMetaBtn);
    row.append(main, controls);
    el.bookmarksList.appendChild(row);
  }

  renderPaginationNav(el.bookmarksPagination, page, 'bookmark', (nextPage) => {
    state.bookmarksPage = nextPage;
    renderBookmarks();
    el.bookmarksMetaBar.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
}

function renderAliases() {
  el.aliasesList.replaceChildren();
  if (state.aliases.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'empty-state';
    empty.textContent = 'Belum ada alias migrasi domain.';
    el.aliasesList.appendChild(empty);
    return;
  }

  for (const alias of state.aliases) {
    const row = document.createElement('div');
    row.className = 'list-row';
    const main = document.createElement('div');
    main.className = 'row-main';
    const pair = document.createElement('p');
    pair.className = 'mono';
    pair.textContent = alias.fromDomain + ' → ' + alias.toDomain;
    main.appendChild(pair);
    if (alias.note) {
      const note = document.createElement('p');
      note.className = 'muted';
      note.textContent = alias.note;
      main.appendChild(note);
    }
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-danger btn-sm';
    delBtn.textContent = 'Hapus';
    delBtn.addEventListener('click', async () => {
      state.aliases = state.aliases.filter((a) => a.id !== alias.id);
      await persistAll();
      renderAliases();
      renderDuplicates();
    });
    row.append(main, delBtn);
    el.aliasesList.appendChild(row);
  }
}

function renderPaginationNav(container, pageResult, itemLabel, onSelectPage) {
  container.replaceChildren();
  if (pageResult.totalItems === 0) {
    container.hidden = true;
    return;
  }
  container.hidden = false;

  const summary = document.createElement('span');
  summary.className = 'mono muted';
  summary.textContent =
    'Halaman ' + pageResult.currentPage + ' dari ' + pageResult.totalPages +
    ' (' + pageResult.totalItems + ' ' + itemLabel + ')';

  const controls = document.createElement('div');
  controls.className = 'pagination-controls';

  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'btn btn-secondary btn-sm';
  prevBtn.textContent = '‹ Sebelumnya';
  prevBtn.disabled = !pageResult.hasPrev;
  prevBtn.addEventListener('click', () => onSelectPage(pageResult.currentPage - 1));
  controls.appendChild(prevBtn);

  const tokens = buildPageTokens(pageResult.currentPage, pageResult.totalPages);
  for (const tok of tokens) {
    if (tok === 'ellipsis') {
      const span = document.createElement('span');
      span.className = 'page-ellipsis';
      span.setAttribute('aria-hidden', 'true');
      span.textContent = '…';
      controls.appendChild(span);
    } else {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'page-btn' + (tok === pageResult.currentPage ? ' active' : '');
      btn.textContent = String(tok);
      btn.setAttribute('aria-label', 'Halaman ' + tok);
      if (tok === pageResult.currentPage) btn.setAttribute('aria-current', 'page');
      btn.addEventListener('click', () => onSelectPage(tok));
      controls.appendChild(btn);
    }
  }

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'btn btn-secondary btn-sm';
  nextBtn.textContent = 'Berikutnya ›';
  nextBtn.disabled = !pageResult.hasNext;
  nextBtn.addEventListener('click', () => onSelectPage(pageResult.currentPage + 1));
  controls.appendChild(nextBtn);

  container.append(summary, controls);
}

function getEffectiveProposal(proposal) {
  const ov = state.analyzerOverrides[proposal.id] || {};
  return {
    proposedName: ov.proposedName ?? proposal.proposedName,
    domainPattern: ov.domainPattern ?? proposal.domainPattern,
    pathPattern: ov.pathPattern ?? proposal.pathPattern,
    targetFolderPath: ov.targetFolderPath ?? proposal.targetFolderPath,
  };
}

function buildRuleFromProposal(proposal, priority) {
  const eff = getEffectiveProposal(proposal);
  return {
    id: 'rule-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
    name: String(eff.proposedName || '').trim() || proposal.proposedName,
    enabled: true,
    priority,
    domainPattern: String(eff.domainPattern || '').trim(),
    pathPattern: String(eff.pathPattern || '').trim(),
    pathMatchType: proposal.pathMatchType || 'contains',
    titleKeyword: proposal.titleKeyword || '',
    matchTags: Array.isArray(proposal.matchTags) ? proposal.matchTags : [],
    matchCategory: proposal.matchCategory || '',
    targetFolderPath: normalizeFolderPath(eff.targetFolderPath) || proposal.targetFolderPath,
    assignTags: Array.isArray(proposal.assignTags) ? proposal.assignTags : [],
    assignCategory: proposal.assignCategory || '',
  };
}

function renderAnalyzer() {
  const analysis = analyzeNaturalFolders({
    folders: state.folders,
    bookmarks: state.bookmarks,
    existingRules: state.rules,
  });

  el.analyzerTabBtn.textContent =
    analysis.proposals.length > 0
      ? 'Analisis Folder Alami (' + analysis.proposals.length + ')'
      : 'Analisis Folder Alami';

  if (analysis.proposals.length > 0) {
    const sampleNames = analysis.proposals
      .slice(0, 2)
      .map((p) => '"' + p.targetFolderPath + '"')
      .join(' dan ');
    el.analyzerCalloutText.textContent =
      'Terdeteksi ' + analysis.proposals.length +
      ' pola folder bookmark alami yang belum memiliki aturan resmi (seperti ' + sampleNames + ').';
    el.analyzerCallout.hidden = false;
  } else {
    el.analyzerCallout.hidden = true;
  }

  el.analyzerFoldersCount.textContent = String(analysis.analyzedFolders);
  el.analyzerCoveredCount.textContent = String(analysis.alreadyCoveredFolders);
  el.analyzerProposalsCount.textContent = String(analysis.proposals.length);
  el.analyzerSkippedCount.textContent = String(analysis.skippedLowSignalFolders || 0);

  const cleanProposals = analysis.proposals.filter((p) => p.conflictCount === 0);
  state.cleanProposals = cleanProposals;
  if (cleanProposals.length > 1) {
    el.promoteAllAnalyzerBtn.textContent = 'Resmikan Semua (' + cleanProposals.length + ')';
    el.promoteAllAnalyzerBtn.hidden = false;
  } else {
    el.promoteAllAnalyzerBtn.hidden = true;
  }

  el.analyzerPageSizeSelect.value = String(state.analyzerPageSize);
  el.analyzerProposalsList.replaceChildren();
  if (analysis.proposals.length === 0) {
    el.analyzerMetaBar.hidden = true;
    const card = document.createElement('div');
    card.className = 'card';
    const empty = document.createElement('p');
    empty.className = 'empty-state';
    empty.textContent =
      analysis.skippedLowSignalFolders > 0
        ? 'Tidak ada pola folder alami yang cukup kuat & konsisten. ' +
          analysis.skippedLowSignalFolders +
          ' folder campuran sengaja dilewati agar tidak menghasilkan aturan mengada-ada.'
        : 'Seluruh folder bookmark alami Anda sudah tercakup aturan resmi, atau belum ada folder kustom berisi minimal 2 bookmark.';
    card.appendChild(empty);
    el.analyzerProposalsList.appendChild(card);
    el.analyzerPagination.hidden = true;
    return;
  }

  const page = paginateList(analysis.proposals, state.analyzerPage, state.analyzerPageSize);
  state.analyzerPage = page.currentPage;
  el.analyzerMetaBar.hidden = false;
  el.analyzerRangeText.textContent =
    'Menampilkan ' + page.startIndex + '–' + page.endIndex + ' dari ' + page.totalItems + ' usulan';

  for (const proposal of page.items) {
    const eff = getEffectiveProposal(proposal);
    const card = document.createElement('article');
    card.className = 'proposal-card';

    const head = document.createElement('div');
    head.className = 'proposal-head';

    const info = document.createElement('div');
    info.className = 'row-main';
    const metaRow = document.createElement('div');
    metaRow.className = 'proposal-meta';

    const folderTitle = document.createElement('strong');
    folderTitle.textContent = 'Folder Alami: ' + proposal.targetFolderPath;
    const conf = document.createElement('span');
    conf.className = 'proposal-conf';
    conf.textContent =
      'Keyakinan ' + proposal.confidence + '% · Presisi ' + (proposal.precision ?? 100) +
      '% (' + proposal.matchedCount + '/' + proposal.totalInFolder + ' bookmark)';
    const status = document.createElement('span');
    status.className = proposal.conflictCount === 0 ? 'proposal-clean' : 'proposal-warn';
    status.textContent = proposal.conflictCount === 0 ? 'Bebas Konflik' : proposal.conflictCount + ' Potensi Konflik';
    metaRow.append(folderTitle, conf, status);

    const signalLine = document.createElement('p');
    signalLine.className = 'muted';
    signalLine.textContent = 'Pola terdeteksi: ' + proposal.signals.join(' · ');
    info.append(metaRow, signalLine);

    const extraCriteria = [];
    if (Array.isArray(proposal.matchTags) && proposal.matchTags.length) {
      extraCriteria.push('Cocokkan Tag: ' + proposal.matchTags.map((t) => '#' + t).join(', '));
    }
    if (proposal.matchCategory) extraCriteria.push('Cocokkan Kategori: ' + proposal.matchCategory);
    if (proposal.titleKeyword) extraCriteria.push('Kata Kunci Judul: ' + proposal.titleKeyword);
    if (extraCriteria.length) {
      const extraLine = document.createElement('p');
      extraLine.className = 'mono muted';
      extraLine.textContent = extraCriteria.join(' · ');
      info.appendChild(extraLine);
    }

    const promoteBtn = document.createElement('button');
    promoteBtn.type = 'button';
    promoteBtn.className = 'btn btn-primary btn-sm';
    promoteBtn.textContent = 'Jadikan Aturan Resmi';
    promoteBtn.addEventListener('click', async () => {
      if (isBusyOperation) return;
      isBusyOperation = true;
      promoteBtn.disabled = true;
      try {
        const maxPrio = state.rules.reduce((m, r) => Math.max(m, r.priority || 0), 0);
        const nextRule = buildRuleFromProposal(proposal, maxPrio + 1);
        state.rules.push(nextRule);
        const ok = await persistAll();
        if (ok) {
          renderRules();
          renderAnalyzer();
          showNotice('Usulan "' + nextRule.name + '" berhasil dijadikan aturan resmi menuju "' + nextRule.targetFolderPath + '".');
        }
      } finally {
        isBusyOperation = false;
        promoteBtn.disabled = false;
      }
    });

    head.append(info, promoteBtn);
    card.appendChild(head);

    const fields = document.createElement('div');
    fields.className = 'proposal-fields';

    const fieldSpecs = [
      { key: 'proposedName', label: 'Nama Aturan Usulan', value: eff.proposedName, mono: false },
      { key: 'domainPattern', label: 'Pola Domain', value: eff.domainPattern, mono: true },
      { key: 'pathPattern', label: 'Pola Path (' + proposal.pathMatchType + ')', value: eff.pathPattern, mono: true },
      { key: 'targetFolderPath', label: 'Folder Tujuan', value: eff.targetFolderPath, mono: false },
    ];
    for (const spec of fieldSpecs) {
      const fWrap = document.createElement('div');
      fWrap.className = 'field';
      const lbl = document.createElement('label');
      const inputId = 'prop-' + spec.key + '-' + proposal.id;
      lbl.setAttribute('for', inputId);
      lbl.textContent = spec.label;
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.id = inputId;
      if (spec.mono) inp.className = 'mono';
      inp.value = spec.value;
      inp.addEventListener('input', () => {
        state.analyzerOverrides[proposal.id] = {
          ...(state.analyzerOverrides[proposal.id] || {}),
          [spec.key]: inp.value,
        };
      });
      fWrap.append(lbl, inp);
      fields.appendChild(fWrap);
    }
    card.appendChild(fields);

    const sampleBox = document.createElement('div');
    sampleBox.className = 'sample-box';
    const sampleHead = document.createElement('span');
    sampleHead.className = 'muted';
    sampleHead.textContent = 'Contoh bookmark di folder ini yang cocok:';
    sampleBox.appendChild(sampleHead);
    for (const bm of proposal.sampleBookmarks) {
      const line = document.createElement('p');
      line.textContent = '· ' + bm.title + ' (' + bm.url + ')';
      sampleBox.appendChild(line);
    }
    card.appendChild(sampleBox);

    el.analyzerProposalsList.appendChild(card);
  }

  renderPaginationNav(el.analyzerPagination, page, 'usulan', (nextPage) => {
    state.analyzerPage = nextPage;
    renderAnalyzer();
    el.analyzerMetaBar.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
}

function renderDuplicates() {
  el.stripTrackingToggle.checked = Boolean(state.settings.stripTrackingParams);
  el.minSegmentsSelect.value = String(state.settings.minPathSegmentsForCrossDomain || 2);
  el.dupPageSizeSelect.value = String(state.dupPageSize);

  const allGroups = findDuplicateGroups(
    state.bookmarks,
    state.aliases,
    state.settings.minPathSegmentsForCrossDomain || 2,
    Boolean(state.settings.stripTrackingParams)
  );

  const crossCount = allGroups.filter(
    (g) => g.reason === 'domain_alias_path' || g.reason === 'cross_domain_same_path'
  ).length;
  const exactCount = allGroups.filter((g) => g.reason === 'exact_canonical').length;

  el.duplicatesTabBtn.textContent =
    allGroups.length > 0 ? 'Deteksi Duplikat (' + allGroups.length + ')' : 'Deteksi Duplikat';
  el.dupFilterAll.textContent = 'Semua (' + allGroups.length + ')';
  el.dupFilterCross.textContent = 'Lintas Domain (' + crossCount + ')';
  el.dupFilterExact.textContent = 'URL Persis (' + exactCount + ')';

  for (const btn of el.dupFilterButtons) {
    btn.classList.toggle('active', btn.dataset.dupFilter === state.dupFilter);
  }

  const filteredGroups =
    state.dupFilter === 'exact'
      ? allGroups.filter((g) => g.reason === 'exact_canonical')
      : state.dupFilter === 'cross_domain'
        ? allGroups.filter(
            (g) => g.reason === 'domain_alias_path' || g.reason === 'cross_domain_same_path'
          )
        : allGroups;

  const page = paginateList(filteredGroups, state.dupPage, state.dupPageSize);
  state.dupPage = page.currentPage;

  el.duplicatesList.replaceChildren();
  if (filteredGroups.length === 0) {
    el.duplicatesMetaBar.hidden = true;
    el.duplicatesPagination.hidden = true;
    const empty = document.createElement('p');
    empty.className = 'empty-state';
    empty.textContent = 'Tidak ditemukan bookmark duplikat pada kategori ini.';
    el.duplicatesList.appendChild(empty);
    return;
  }

  el.duplicatesMetaBar.hidden = false;
  el.duplicatesRangeText.textContent =
    'Menampilkan ' + page.startIndex + '–' + page.endIndex + ' dari ' + page.totalItems + ' grup duplikat';

  page.items.forEach((group, groupIdx) => {
    const wrap = document.createElement('div');
    wrap.className = 'dup-group';

    let keepId = group.items[0].id;

    const head = document.createElement('div');
    head.className = 'dup-head';
    const meta = document.createElement('div');
    const title = document.createElement('p');
    title.className = 'row-title';
    title.textContent =
      group.reason === 'exact_canonical'
        ? 'URL Kanonis Persis'
        : group.reason === 'domain_alias_path'
        ? 'Migrasi Domain Terdaftar'
        : 'Path Sama di Domain Berbeda';
    const keyP = document.createElement('p');
    keyP.className = 'mono muted';
    keyP.textContent = 'Kunci bersama: ' + group.key;
    meta.append(title, keyP);

    const cleanBtn = document.createElement('button');
    cleanBtn.type = 'button';
    cleanBtn.className = 'btn btn-primary btn-sm';
    cleanBtn.textContent = 'Hapus ' + (group.items.length - 1) + ' Duplikat';
    cleanBtn.addEventListener('click', async () => {
      if (isBusyOperation) return;
      isBusyOperation = true;
      cleanBtn.disabled = true;
      try {
        const toRemove = group.items.filter((i) => i.id !== keepId);
        let removedCount = 0;
        for (const item of toRemove) {
          try {
            await chrome.bookmarks.remove(item.id);
            removedCount++;
          } catch {
            // ignore if already removed or locked
          }
        }
        await loadBookmarksFromBrowser();
        renderBookmarks();
        renderAnalyzer();
        renderDuplicates();
        showNotice('Menghapus ' + removedCount + ' bookmark duplikat.');
      } catch {
        showNotice('Gagal menyegarkan daftar setelah menghapus duplikat.', true);
      } finally {
        isBusyOperation = false;
        cleanBtn.disabled = false;
      }
    });

    head.append(meta, cleanBtn);
    wrap.appendChild(head);

    const radioGroupName = 'dup-' + group.reason + '-' + groupIdx;
    for (const item of group.items) {
      const label = document.createElement('label');
      label.className = 'dup-option';
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = radioGroupName;
      radio.checked = item.id === keepId;
      radio.addEventListener('change', () => {
        keepId = item.id;
      });
      const info = document.createElement('div');
      const t = document.createElement('p');
      t.className = 'row-title';
      t.textContent = item.title;
      const u = document.createElement('p');
      u.className = 'mono muted';
      u.textContent = item.url;
      const f = document.createElement('p');
      f.className = 'muted';
      f.textContent = 'Folder: ' + item.folderPath;
      info.append(t, u, f);
      label.append(radio, info);
      wrap.appendChild(label);
    }

    el.duplicatesList.appendChild(wrap);
  });

  renderPaginationNav(el.duplicatesPagination, page, 'grup duplikat', (nextPage) => {
    state.dupPage = nextPage;
    renderDuplicates();
    el.duplicatesMetaBar.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
}

function renderExportJson() {
  const payload = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    app: 'bookmark-rules-extension',
    rules: state.rules,
    categories: state.categories,
    tags: state.tags,
    domainAliases: state.aliases,
    settings: state.settings,
  };
  el.exportJsonArea.value = JSON.stringify(payload, null, 2);
}

function renderAll() {
  el.autoSortToggle.checked = Boolean(state.settings.autoSortOnCreate);
  renderCategorySelects();
  renderRules();
  renderAnalyzer();
  renderBookmarks();
  renderAliases();
  renderDuplicates();
  renderExportJson();
}

function renderModalMovesPage() {
  el.modalMoveList.replaceChildren();
  if (state.pendingMoves.length === 0) {
    el.modalSummary.textContent = 'Semua bookmark Anda sudah berada di folder yang sesuai aturan.';
    const empty = document.createElement('p');
    empty.className = 'empty-state';
    empty.textContent = 'Tidak ada perubahan yang perlu diterapkan.';
    el.modalMoveList.appendChild(empty);
    el.modalMovePagination.hidden = true;
    el.confirmSortBtn.disabled = true;
    return;
  }

  const selectedCount = state.pendingMoves.filter((m) => m.selected).length;
  el.modalSummary.textContent =
    selectedCount + ' dari ' + state.pendingMoves.length +
    ' bookmark dipilih untuk dipindahkan. Hilangkan centang jika ingin melewati item tertentu.';
  el.confirmSortBtn.disabled = isBusyOperation || selectedCount === 0;

  const page = paginateList(state.pendingMoves, state.modalMovePage, state.modalMovePageSize);
  state.modalMovePage = page.currentPage;

  for (const move of page.items) {
    const itemLabel = document.createElement('label');
    itemLabel.className = 'move-item';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = Boolean(move.selected);
    cb.addEventListener('change', () => {
      move.selected = cb.checked;
      const nextSelected = state.pendingMoves.filter((m) => m.selected).length;
      el.modalSummary.textContent =
        nextSelected + ' dari ' + state.pendingMoves.length +
        ' bookmark dipilih untuk dipindahkan. Hilangkan centang jika ingin melewati item tertentu.';
      el.confirmSortBtn.disabled = isBusyOperation || nextSelected === 0;
    });
    const info = document.createElement('div');
    const title = document.createElement('p');
    title.className = 'row-title';
    title.textContent = move.bm.title;
    const route = document.createElement('p');
    route.className = 'muted';
    route.textContent = move.bm.folderPath + ' → ' + move.targetPath + ' · Aturan: ' + move.rule.name;
    info.append(title, route);
    itemLabel.append(cb, info);
    el.modalMoveList.appendChild(itemLabel);
  }

  renderPaginationNav(el.modalMovePagination, page, 'pemindahan', (nextPage) => {
    state.modalMovePage = nextPage;
    renderModalMovesPage();
    el.modalMoveList.scrollTop = 0;
  });
}

async function openSortPreviewModal() {
  if (isBusyOperation) return;
  isBusyOperation = true;
  el.runPreviewBtn.disabled = true;
  try {
    await loadBookmarksFromBrowser();
    state.pendingMoves = [];
    state.modalMovePage = 1;

    for (const bm of state.bookmarks) {
      const matched = matchRule(bm, state.rules);
      if (!matched || !matched.targetFolderPath) continue;
      const normalizedTarget = normalizeFolderPath(matched.targetFolderPath);
      if (!normalizedTarget || isAlreadyInTargetFolder(bm.folderPath, normalizedTarget)) continue;
      state.pendingMoves.push({ bm, rule: matched, targetPath: normalizedTarget, selected: true });
    }

    renderModalMovesPage();
    el.previewModal.hidden = false;
  } catch {
    showNotice('Gagal membaca daftar bookmark untuk pratinjau sortir.', true);
  } finally {
    isBusyOperation = false;
    el.runPreviewBtn.disabled = false;
  }
}

// Event bindings
for (const btn of el.tabs) {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
}

el.autoSortToggle.addEventListener('change', async () => {
  state.settings.autoSortOnCreate = el.autoSortToggle.checked;
  await persistAll();
  showNotice(
    state.settings.autoSortOnCreate
      ? 'Sortir otomatis aktif: bookmark baru langsung diarahkan sesuai aturan.'
      : 'Mode manual aktif: sortir hanya berjalan setelah Anda konfirmasi.'
  );
});

el.ruleForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  el.ruleFormError.hidden = true;

  const name = el.ruleName.value.trim();
  const targetFolderPath = normalizeFolderPath(el.ruleTarget.value);
  const domainPattern = el.ruleDomain.value.trim();
  const pathPattern = el.rulePath.value.trim();
  const pathMatchType = el.rulePathMode.value;
  const titleKeyword = el.ruleTitleKw.value.trim();
  const matchTags = parseCsvTags(el.ruleMatchTags.value);
  const matchCategory = el.ruleMatchCategory.value;
  const assignTags = parseCsvTags(el.ruleAssignTags.value);
  const assignCategory = el.ruleAssignCategory.value;

  if (!name || !targetFolderPath) {
    el.ruleFormError.textContent = 'Nama aturan dan folder tujuan wajib diisi.';
    el.ruleFormError.hidden = false;
    return;
  }
  if (!domainPattern && !pathPattern && !titleKeyword && matchTags.length === 0 && !matchCategory) {
    el.ruleFormError.textContent = 'Isi minimal satu kondisi (Domain, Path, Judul, Tag, atau Kategori).';
    el.ruleFormError.hidden = false;
    return;
  }

  const draftIssues = getDraftIssues();
  const blockingErr = draftIssues.find((i) => i.severity === 'error');
  if (blockingErr) {
    el.ruleFormError.textContent = blockingErr.title + ': ' + blockingErr.message;
    el.ruleFormError.hidden = false;
    return;
  }

  const editId = el.editRuleId.value;
  if (editId) {
    state.rules = state.rules.map((r) =>
      r.id === editId
        ? {
            ...r,
            name,
            domainPattern,
            pathPattern,
            pathMatchType,
            titleKeyword,
            matchTags,
            matchCategory,
            targetFolderPath,
            assignTags,
            assignCategory,
          }
        : r
    );
    showNotice('Aturan "' + name + '" diperbarui.');
  } else {
    const maxPrio = state.rules.reduce((m, r) => Math.max(m, r.priority || 0), 0);
    state.rules.push({
      id: 'rule-' + Date.now(),
      name,
      enabled: true,
      priority: maxPrio + 1,
      domainPattern,
      pathPattern,
      pathMatchType,
      titleKeyword,
      matchTags,
      matchCategory,
      targetFolderPath,
      assignTags,
      assignCategory,
    });
    showNotice('Aturan baru "' + name + '" disimpan.');
  }

  await persistAll();
  resetRuleForm();
  renderRules();
  renderAnalyzer();
});

for (const inputEl of [
  el.ruleName,
  el.ruleTarget,
  el.ruleDomain,
  el.rulePath,
  el.rulePathMode,
  el.ruleTitleKw,
  el.ruleMatchTags,
  el.ruleMatchCategory,
]) {
  inputEl.addEventListener('input', renderDraftPreview);
  inputEl.addEventListener('change', renderDraftPreview);
}

el.cancelEditRuleBtn.addEventListener('click', resetRuleForm);
el.testerUrl.addEventListener('input', renderLiveTester);
el.testerTitle.addEventListener('input', renderLiveTester);
el.testerTag.addEventListener('input', renderLiveTester);

el.addCategoryForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const val = el.newCategoryInput.value.trim();
  if (!val) return;
  if (!state.categories.includes(val)) state.categories.push(val);
  el.newCategoryInput.value = '';
  await persistAll();
  renderCategorySelects();
  renderBookmarks();
});

el.addTagForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const val = el.newTagInput.value.trim().replace(/^#/, '').toLowerCase();
  if (!val) return;
  if (!state.tags.includes(val)) state.tags.push(val);
  el.newTagInput.value = '';
  await persistAll();
  renderCategorySelects();
});

el.rulesPageSizeSelect.addEventListener('change', () => {
  state.rulesPageSize = Number(el.rulesPageSizeSelect.value) || 10;
  state.rulesPage = 1;
  renderRules();
});

el.bookmarkSearchInput.addEventListener('input', () => {
  state.bookmarksPage = 1;
  renderBookmarks();
});

el.bookmarksPageSizeSelect.addEventListener('change', () => {
  state.bookmarksPageSize = Number(el.bookmarksPageSizeSelect.value) || 25;
  state.bookmarksPage = 1;
  renderBookmarks();
});

el.analyzerPageSizeSelect.addEventListener('change', () => {
  state.analyzerPageSize = Number(el.analyzerPageSizeSelect.value) || 10;
  state.analyzerPage = 1;
  renderAnalyzer();
});

el.openAnalyzerFromCalloutBtn.addEventListener('click', () => switchTab('analyzer'));
el.promoteAllAnalyzerBtn.addEventListener('click', async () => {
  if (isBusyOperation || !state.cleanProposals.length) return;
  isBusyOperation = true;
  el.promoteAllAnalyzerBtn.disabled = true;
  try {
    let maxPrio = state.rules.reduce((m, r) => Math.max(m, r.priority || 0), 0);
    const count = state.cleanProposals.length;
    for (const prop of state.cleanProposals) {
      maxPrio++;
      state.rules.push(buildRuleFromProposal(prop, maxPrio));
    }
    const ok = await persistAll();
    if (ok) {
      renderRules();
      renderAnalyzer();
      showNotice(count + ' usulan aturan bebas konflik berhasil diresmikan.');
    }
  } finally {
    isBusyOperation = false;
    el.promoteAllAnalyzerBtn.disabled = false;
  }
});
el.rescanAnalyzerBtn.addEventListener('click', async () => {
  if (isBusyOperation) return;
  isBusyOperation = true;
  el.rescanAnalyzerBtn.disabled = true;
  try {
    state.analyzerOverrides = {};
    state.analyzerPage = 1;
    await loadBookmarksFromBrowser();
    renderAnalyzer();
    showNotice('Struktur folder alami dipindai ulang berdasarkan bookmark browser terbaru.');
  } catch {
    showNotice('Gagal memindai ulang struktur folder alami.', true);
  } finally {
    isBusyOperation = false;
    el.rescanAnalyzerBtn.disabled = false;
  }
});

for (const btn of el.dupFilterButtons) {
  btn.addEventListener('click', () => {
    state.dupFilter = btn.dataset.dupFilter || 'all';
    state.dupPage = 1;
    renderDuplicates();
  });
}

el.dupPageSizeSelect.addEventListener('change', () => {
  state.dupPageSize = Number(el.dupPageSizeSelect.value) || 10;
  state.dupPage = 1;
  renderDuplicates();
});

el.rescanDuplicatesBtn.addEventListener('click', async () => {
  if (isBusyOperation) return;
  isBusyOperation = true;
  el.rescanDuplicatesBtn.disabled = true;
  try {
    await loadBookmarksFromBrowser();
    state.dupPage = 1;
    renderDuplicates();
    showNotice('Pemindaian duplikat selesai.');
  } catch {
    showNotice('Gagal memindai ulang bookmark duplikat.', true);
  } finally {
    isBusyOperation = false;
    el.rescanDuplicatesBtn.disabled = false;
  }
});

el.stripTrackingToggle.addEventListener('change', async () => {
  state.settings.stripTrackingParams = el.stripTrackingToggle.checked;
  state.dupPage = 1;
  await persistAll();
  renderDuplicates();
});

el.minSegmentsSelect.addEventListener('change', async () => {
  state.settings.minPathSegmentsForCrossDomain = Number(el.minSegmentsSelect.value);
  state.dupPage = 1;
  await persistAll();
  renderDuplicates();
});

el.addAliasForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const fromDomain = el.aliasFromInput.value.trim().toLowerCase().replace(/^https?:\\/\\//, '').replace(/\\/.*$/, '');
  const toDomain = el.aliasToInput.value.trim().toLowerCase().replace(/^https?:\\/\\//, '').replace(/\\/.*$/, '');
  const note = el.aliasNoteInput.value.trim();
  if (!fromDomain || !toDomain || fromDomain === toDomain) return;
  state.aliases.push({ id: 'alias-' + Date.now(), fromDomain, toDomain, note });
  el.addAliasForm.reset();
  await persistAll();
  renderAliases();
  renderDuplicates();
});

el.downloadJsonBtn.addEventListener('click', () => {
  const blob = new Blob([el.exportJsonArea.value], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'bookmark-rules-aturan-' + new Date().toISOString().slice(0, 10) + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

el.importFileInput.addEventListener('change', () => {
  const file = el.importFileInput.files?.[0];
  if (!file) return;
  if (file.size > 5 * 1024 * 1024) {
    el.importError.textContent = 'Ukuran berkas melebihi batas aman 5 MB.';
    el.importError.hidden = false;
    el.importFileInput.value = '';
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    el.importJsonArea.value = typeof reader.result === 'string' ? reader.result : '';
    el.importError.hidden = true;
    el.importFileInput.value = '';
  };
  reader.onerror = () => {
    el.importError.textContent = 'Gagal membaca berkas JSON dari perangkat.';
    el.importError.hidden = false;
    el.importFileInput.value = '';
  };
  reader.readAsText(file);
});

el.applyImportBtn.addEventListener('click', async () => {
  if (isBusyOperation) return;
  el.importError.hidden = true;
  const sanitized = sanitizeImportedPayload(el.importJsonArea.value);
  if (!sanitized.ok || !sanitized.payload) {
    el.importError.textContent = sanitized.error || 'Gagal memvalidasi berkas JSON.';
    el.importError.hidden = false;
    return;
  }

  isBusyOperation = true;
  el.applyImportBtn.disabled = true;
  try {
    const parsed = sanitized.payload;
    const mode = el.importModeSelect.value;
    if (mode === 'replace') {
      state.rules = parsed.rules;
      if (parsed.domainAliases.length > 0) state.aliases = parsed.domainAliases;
      if (parsed.categories.length > 0) state.categories = parsed.categories;
      if (parsed.tags.length > 0) state.tags = parsed.tags;
      state.settings = { ...state.settings, ...parsed.settings };
    } else {
      const ids = new Set(state.rules.map((r) => r.id));
      for (const r of parsed.rules) {
        if (!ids.has(r.id)) state.rules.push({ ...r, priority: state.rules.length + 1 });
      }
      if (parsed.domainAliases.length > 0) {
        const keys = new Set(state.aliases.map((a) => a.fromDomain + '->' + a.toDomain));
        for (const a of parsed.domainAliases) {
          if (!keys.has(a.fromDomain + '->' + a.toDomain)) state.aliases.push(a);
        }
      }
      if (parsed.categories.length > 0) {
        state.categories = Array.from(new Set([...state.categories, ...parsed.categories]));
      }
      if (parsed.tags.length > 0) {
        state.tags = Array.from(new Set([...state.tags, ...parsed.tags]));
      }
    }
    const ok = await persistAll();
    if (ok) {
      renderAll();
      const droppedNote = parsed.droppedRules > 0 ? ' (' + parsed.droppedRules + ' entri rusak dilewati)' : '';
      showNotice('Berhasil mengimpor ' + parsed.rules.length + ' aturan (' + mode + ')' + droppedNote + '.');
    }
  } finally {
    isBusyOperation = false;
    el.applyImportBtn.disabled = false;
  }
});

el.runPreviewBtn.addEventListener('click', openSortPreviewModal);
el.closeModalBtn.addEventListener('click', () => {
  if (!isBusyOperation) el.previewModal.hidden = true;
});
el.cancelModalBtn.addEventListener('click', () => {
  if (!isBusyOperation) el.previewModal.hidden = true;
});
el.confirmSortBtn.addEventListener('click', async () => {
  if (isBusyOperation) return;
  const selectedMoves = state.pendingMoves
    .filter((m) => m.selected)
    .map((m) => ({
      bookmarkId: m.bm.id,
      targetFolderPath: m.targetPath,
      assignTags: Array.isArray(m.rule.assignTags) ? m.rule.assignTags : [],
      assignCategory: m.rule.assignCategory || '',
    }));
  if (selectedMoves.length === 0) return;

  isBusyOperation = true;
  el.confirmSortBtn.disabled = true;
  el.cancelModalBtn.disabled = true;
  el.closeModalBtn.disabled = true;
  try {
    const res = await chrome.runtime.sendMessage({
      type: 'APPLY_SORT_MOVES',
      payload: { moves: selectedMoves },
    });
    if (!res || !res.ok) {
      showNotice(res?.error || 'Gagal menerapkan sortir bookmark melalui service worker.', true);
      return;
    }
    el.previewModal.hidden = true;
    await loadBookmarksFromBrowser();
    renderBookmarks();
    renderAnalyzer();
    renderDuplicates();
    showNotice(
      res.failed > 0
        ? res.moved + ' bookmark dipindahkan (' + res.failed + ' dilewati karena terkunci/dihapus).'
        : res.moved + ' bookmark berhasil dipindahkan sesuai aturan.'
    );
  } catch {
    showNotice('Gagal berkomunikasi dengan service worker saat menyortir bookmark.', true);
  } finally {
    isBusyOperation = false;
    el.cancelModalBtn.disabled = false;
    el.closeModalBtn.disabled = false;
    el.confirmSortBtn.disabled = false;
  }
});

loadInitialData();
`;
}
