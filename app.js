const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const rp = n => 'Rp' + Math.round(Number(n) || 0).toLocaleString('id-ID');
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
const sum = (a, i) => a.reduce((t, r) => t + (Number(r[i]) || 0), 0);
const uid = () => Date.now() + '-' + Math.random().toString(36).slice(2);
const store = { get: k => localStorage.getItem(k) || '', set: (k, v) => localStorage.setItem(k, v) };
let db = null, page = 'Dashboard', cart = {}, saleId = uid(), busy = false, edit = null, table = [], last = '';
let flt = { q: '', cat: '' }, rep = { type: 'Penjualan harian', from: today().slice(0, 8) + '01', to: today() };
const PAGES = ['Dashboard','Kasir','Menu','Stok','Riwayat Stok','Resep','Pengeluaran','Laporan','Pengaturan'];

function toast(m, bad) {
  const t = $('#toast'); t.textContent = m; t.className = bad ? 'err' : ''; t.style.display = 'block';
  clearTimeout(t.timer); t.timer = setTimeout(() => t.style.display = 'none', 4000);
}
async function api(action, data, sheet) {
  if (busy) return false;
  if (!store.get('url')) { toast('Isi URL dan PIN di Pengaturan', true); return false; }
  busy = true; document.body.style.cursor = 'wait';
  document.querySelectorAll('button').forEach(b => b.disabled = true);
  try {
    const r = await (await fetch(store.get('url'), { method: 'POST', body: JSON.stringify({ pin: store.get('pin'), action, data, sheet }) })).json();
    if (!r.ok) throw new Error(r.error);
    db = r.data; last = r.no; return true;
  } catch (e) {
    toast(e.message === 'Failed to fetch' ? 'Gagal terhubung. Cek internet/URL, lalu coba lagi.' : e.message, true); return false;
  } finally {
    busy = false; document.body.style.cursor = '';
    document.querySelectorAll('button').forEach(b => b.disabled = false);
  }
}
const tbl = (head, rows, actions) => `<div class="scroll"><table><tr>${head.map(h => `<th>${h}</th>`).join('')}${actions ? '<th class="noprint">Aksi</th>' : ''}</tr>${
  rows.map((r, i) => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}${actions ? `<td class="noprint">${actions(i)}</td>` : ''}</tr>`).join('') || '<tr><td colspan="9">Belum ada data</td></tr>'}</table></div>`;
const field = (label, v = '', type = 'text', opts) => `<label>${label}${opts
  ? `<select name="f">${opts.map(o => { const [val, text] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(val)}" ${val == v ? 'selected' : ''}>${esc(text)}</option>`; }).join('')}</select>`
  : `<input name="f" type="${type}" value="${esc(v)}" ${type === 'number' ? 'min="0" step="any"' : ''}>`}</label>`;
const form = (id, fields) => `<div class="form" id="${id}">${fields}<button data-submit="${id}">Simpan</button><button class="alt" data-cancel>Batal</button></div>`;
const rowButtons = k => `<button class="alt" data-edit="${esc(k)}">Edit</button> <button class="bad" data-del="${esc(k)}">Hapus</button>`;

const views = {
  Dashboard() {
    const t = db.Transaksi.filter(r => r[0] === today()), pay = m => sum(t.filter(r => r[7] === m), 6);
    const best = ranking(t)[0];
    const cards = [['Penjualan hari ini', rp(sum(t, 6))], ['Jumlah transaksi', new Set(t.map(r => r[2])).size], ['Tunai', rp(pay('Tunai'))], ['QRIS', rp(pay('QRIS'))],
      ['Pengeluaran', rp(sum(db.Pengeluaran.filter(r => r[0] === today()), 4))], ['Laba kotor', rp(sum(t, 14))], ['Menu terjual', sum(t, 4)], ['Menu terlaris', best ? best[0] : '-'],
      ['Stok menipis', db.Stok.filter(r => r[9] === 'Menipis').length], ['Stok habis', db.Stok.filter(r => r[9] === 'Habis').length]];
    return `<div class="grid">${cards.map(c => `<div class="card">${c[0]}<b>${esc(c[1])}</b></div>`).join('')}</div>`;
  },
  Kasir() {
    const cats = [...new Set(db['Daftar Menu'].map(m => m[2]))];
    return `<div class="pos"><section><div class="bar"><input id="q" placeholder="Cari menu" value="${esc(flt.q)}">
      ${['', ...cats].map(c => `<button class="${flt.cat === c ? '' : 'alt'}" data-cat="${esc(c)}">${esc(c || 'Semua')}</button>`).join('')}</div><div class="grid" id="menus">${menuCards()}</div></section>
      <section class="cart" id="cart">${cartHtml()}</section></div>`;
  },
  Menu() {
    const r = db['Daftar Menu'], m = r.find(x => x[0] === edit) || [];
    return form('Daftar Menu', field('Nama menu', m[1]) + field('Kategori', m[2], 'text', ['Makanan','Minuman','Camilan']) + field('Harga modal', m[3], 'number') + field('Harga jual', m[4], 'number') + field('Status', m[6], 'text', ['Aktif','Nonaktif']))
      + tbl(['Kode','Nama','Kategori','Modal','Jual','Untung','Status'], r, i => rowButtons(r[i][0]));
  },
  Stok() {
    const r = db.Stok, b = r.find(x => x[0] === edit) || [];
    const move = r.length ? `<h3>Catat pergerakan stok</h3><div class="form" id="move">${field('Barang', '', 'text', r.map(x => [x[0], x[1]]))}${field('Jenis', '', 'text', ['Stok Masuk','Stok Keluar','Penyesuaian Stok'])}${field('Jumlah (penyesuaian: isi stok sebenarnya)', '', 'number')}${field('Keterangan')}<button data-submit="move">Catat</button></div>` : '';
    return `<h3>Data barang</h3>` + form('Stok', field('Nama barang', b[1]) + field('Kategori', b[2] || 'Bahan') + field('Stok awal', b[3], 'number') + field('Satuan', b[7]) + field('Stok minimum', b[8], 'number'))
      + move + tbl(['Kode','Nama','Kategori','Awal','Masuk','Keluar','Akhir','Satuan','Min','Status'], r, i => rowButtons(r[i][0]));
  },
  'Riwayat Stok': () => tbl(['Tanggal','No','Kode','Barang','Jenis','Jumlah','Satuan','Keterangan'], [...db['Riwayat Stok']].reverse()),
  Resep() {
    const r = db['Resep Menu'], x = r.find(a => a[0] + '|' + a[2] === edit) || [];
    return form('Resep Menu', field('Menu', x[0], 'text', db['Daftar Menu'].map(m => [m[0], m[1]])) + field('Bahan', x[2], 'text', db.Stok.map(b => [b[0], `${b[1]} (${b[7]})`])) + field('Jumlah pemakaian', x[4], 'number'))
      + tbl(['Kode menu','Menu','Kode bahan','Bahan','Jumlah','Satuan'], r, i => rowButtons(r[i][0] + '|' + r[i][2]));
  },
  Pengeluaran() {
    const r = [...db.Pengeluaran].reverse(), p = r.find(x => x[1] === edit) || [];
    return form('Pengeluaran', field('Tanggal', p[0] || today(), 'date') + field('Kategori', p[2], 'text', ['Bahan baku','Listrik/Air','Gaji','Sewa','Lainnya']) + field('Keterangan', p[3]) + field('Jumlah', p[4], 'number') + field('Metode', p[5], 'text', ['Tunai','QRIS']) + field('Bukti/referensi', p[6]))
      + tbl(['Tanggal','No','Kategori','Keterangan','Jumlah','Metode','Bukti'], r, i => rowButtons(r[i][1]));
  },
  Laporan() {
    table = report();
    const history = rep.type === 'Riwayat transaksi';
    return `<div class="bar noprint"><select id="type">${['Penjualan harian','Penjualan mingguan','Penjualan bulanan','Pengeluaran','Laba kotor','Menu terlaris','Stok','Riwayat transaksi'].map(t => `<option ${t === rep.type ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <input id="from" type="date" value="${rep.from}"><input id="to" type="date" value="${rep.to}"><button data-csv>Ekspor Excel (CSV)</button><button data-pdf>Cetak / PDF</button></div>
      <h3>${rep.type}${rep.type === 'Stok' ? ' saat ini' : `, ${rep.from} s.d. ${rep.to}`}</h3>` + tbl(table[0], table.slice(1), history && (i => `<button data-print="${esc(table[i + 1][0])}">Struk</button>`));
  },
  Pengaturan: () => `<div class="form" id="set">${field('URL Web App', store.get('url'), 'url')}${field('PIN', store.get('pin'), 'password')}${field('Nama kasir', store.get('kasir'))}<button data-submit="set">Simpan & hubungkan</button></div>`
};
function ranking(rows) {
  const m = {}; rows.forEach(r => { m[r[3]] ||= [r[3], 0, 0]; m[r[3]][1] += r[4]; m[r[3]][2] += r[6]; });
  return Object.values(m).sort((a, b) => b[1] - a[1]);
}
function report() {
  const inRange = r => r[0] >= rep.from && r[0] <= rep.to;
  const t = db.Transaksi.filter(inRange), x = db.Pengeluaran.filter(inRange);
  if (rep.type === 'Stok') return [['Kode','Nama','Akhir','Satuan','Status'], ...db.Stok.map(r => [r[0], r[1], r[6], r[7], r[9]])];
  if (rep.type === 'Pengeluaran') return [['Tanggal','No','Kategori','Keterangan','Jumlah','Metode'], ...x.map(r => r.slice(0, 6)), ['TOTAL','','','', sum(x, 4), '']];
  if (rep.type === 'Menu terlaris') return [['Menu','Terjual','Penjualan'], ...ranking(t)];
  if (rep.type === 'Laba kotor') return [['Penjualan','Modal','Laba kotor','Pengeluaran','Laba setelah pengeluaran'], [sum(t, 6), sum(t, 13), sum(t, 14), sum(x, 4), sum(t, 14) - sum(x, 4)]];
  if (rep.type === 'Riwayat transaksi') return [['No','Tanggal','Jam','Kasir','Metode','Total'], ...[...new Set(t.map(r => r[2]))].reverse().map(no => { const a = t.filter(r => r[2] === no); return [no, a[0][0], a[0][1], a[0][10], a[0][7], sum(a, 6)]; })];
  const key = d => {
    if (rep.type === 'Penjualan bulanan') return d.slice(0, 7);
    if (rep.type === 'Penjualan harian') return d;
    const w = new Date(d + 'T00:00:00Z'); w.setUTCDate(w.getUTCDate() - (w.getUTCDay() + 6) % 7);
    return 'Mulai ' + w.toISOString().slice(0, 10);
  };
  const g = {}; t.forEach(r => (g[key(r[0])] ||= []).push(r));
  return [['Periode','Transaksi','Menu terjual','Penjualan','Laba kotor'], ...Object.keys(g).sort().map(k => [k, new Set(g[k].map(r => r[2])).size, sum(g[k], 4), sum(g[k], 6), sum(g[k], 14)]), ['TOTAL', new Set(t.map(r => r[2])).size, sum(t, 4), sum(t, 6), sum(t, 14)]];
}
const menuCards = () => db['Daftar Menu'].filter(m => m[6] === 'Aktif' && (!flt.cat || m[2] === flt.cat) && m[1].toLowerCase().includes(flt.q.toLowerCase()))
  .map(m => `<button class="card" data-add="${m[0]}">${esc(m[1])}<b>${rp(m[4])}</b></button>`).join('') || 'Menu tidak ditemukan';
const items = () => Object.entries(cart).map(([k, q]) => ({ m: db['Daftar Menu'].find(r => r[0] === k), q })).filter(x => x.m);
const total = () => items().reduce((t, x) => t + x.m[4] * x.q, 0);
function cartHtml() {
  return `<b>Pesanan</b>${items().map(x => `<div class="line"><span>${esc(x.m[1])}<br><small>${x.q} × ${rp(x.m[4])} = ${rp(x.q * x.m[4])}</small></span>
    <button class="alt" data-qty="${x.m[0]}|-1">−</button>${x.q}<button class="alt" data-qty="${x.m[0]}|1">+</button><button class="bad" data-qty="${x.m[0]}|0" aria-label="Hapus">✕</button></div>`).join('') || '<p>Ketuk menu untuk menambahkan.</p>'}
    <b>Total ${rp(total())}</b>${field('Kasir', store.get('kasir')).replace('name="f"', 'id="kasir"')}
    <label>Pembayaran<select id="metode"><option>Tunai</option><option>QRIS</option></select></label>
    <label>Uang dibayar<input id="bayar" type="number" min="0" inputmode="numeric"></label><div id="change">Kembalian: Rp0</div>
    <label>Catatan<input id="ket"></label><button data-pay>Simpan transaksi</button>`;
}
function change() {
  const qris = $('#metode').value === 'QRIS';
  $('#bayar').disabled = qris; if (qris) $('#bayar').value = total();
  const k = $('#bayar').value - total();
  $('#change').textContent = k < 0 ? 'Kurang: ' + rp(-k) : 'Kembalian: ' + rp(k);
}
function drawCart() {
  const keep = ['kasir','metode','bayar','ket'].map(id => [id, $('#' + id).value]);
  $('#cart').innerHTML = cartHtml(); keep.forEach(([id, v]) => $('#' + id).value = v); change();
}
function printReceipt(no) {
  const r = db.Transaksi.filter(x => x[2] === no), a = r[0]; if (!a) return;
  const line = (l, v) => `<div><span>${esc(l)}</span><span>${esc(v)}</span></div>`;
  $('#struk').innerHTML = `<center><b>KriukKas</b></center><hr>${line('No', no)}${line('Waktu', a[0] + ' ' + a[1])}${line('Kasir', a[10])}<hr>${r.map(x => `${esc(x[3])}${line(x[4] + ' x ' + rp(x[5]), rp(x[6]))}`).join('')}<hr>${line('TOTAL', rp(sum(r, 6)))}${line('Metode', a[7])}${line('Dibayar', rp(a[8]))}${line('Kembali', rp(a[9]))}<hr><center>Terima kasih, selamat menikmati!</center>`;
  document.body.classList.add('receipt'); window.print();
}
window.onafterprint = () => document.body.classList.remove('receipt');
function render() {
  $('#nav').innerHTML = PAGES.map(p => `<button class="${p === page ? 'on' : ''}" data-page="${p}">${p}</button>`).join('');
  $('#main').innerHTML = !db && page !== 'Pengaturan' ? '<p>Belum terhubung. Buka Pengaturan atau tekan Muat ulang.</p>' : views[page]();
  if (page === 'Kasir' && db) change();
}
document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b || busy) return;
  const d = b.dataset;
  if (b.id === 'reload') { if (await api('load')) { render(); toast('Data diperbarui'); } }
  else if (d.page) { page = d.page; edit = null; render(); }
  else if ('cat' in d) { flt.cat = d.cat; const keep = { ...cart }; render(); cart = keep; }
  else if (d.add) { cart[d.add] = (cart[d.add] || 0) + 1; saleId = uid(); drawCart(); }
  else if (d.qty) { const [k, n] = d.qty.split('|'); cart[k] += +n; if (+n === 0 || cart[k] < 1) delete cart[k]; saleId = uid(); drawCart(); }
  else if ('pay' in d) {
    if (!items().length) return toast('Keranjang kosong', true);
    const kasir = $('#kasir').value.trim(), metode = $('#metode').value, bayar = $('#bayar').value;
    if (!kasir) return toast('Isi nama kasir', true);
    if (metode === 'Tunai' && +bayar < total()) return toast('Uang dibayar kurang', true);
    if (metode === 'QRIS' && !confirm('Pembayaran QRIS sudah masuk?')) return;
    store.set('kasir', kasir);
    const ok = await api('sale', { id: saleId, kasir, metode, bayar, ket: $('#ket').value, items: items().map(x => ({ kode: x.m[0], qty: x.q })) });
    if (ok) { const no = last; cart = {}; saleId = uid(); render(); toast('Tersimpan: ' + no); if (confirm('Cetak struk?')) printReceipt(no); }
  }
  else if (d.edit) { edit = d.edit; render(); scrollTo(0, 0); }
  else if ('cancel' in d) { edit = null; render(); }
  else if (d.del) { if (confirm('Hapus data ini?') && await api('del', d.del, { Menu: 'Daftar Menu', Resep: 'Resep Menu' }[page] || page)) { edit = null; render(); toast('Terhapus'); } }
  else if (d.submit) {
    const v = [...document.getElementById(d.submit).querySelectorAll('[name=f]')].map(x => x.value);
    if (d.submit === 'set') { store.set('url', v[0].trim()); store.set('pin', v[1]); store.set('kasir', v[2]); if (await api('load')) { page = 'Dashboard'; render(); toast('Terhubung'); } return; }
    let data = v;
    if (d.submit === 'Daftar Menu' || d.submit === 'Stok') data = [edit || '', ...v];
    if (d.submit === 'Pengeluaran') data = [edit || '', ...v];
    if (d.submit === 'Resep Menu' && edit && edit !== v[0] + '|' + v[1] && !await api('del', edit, 'Resep Menu')) return;
    const ok = d.submit === 'move' ? await api('move', v) : await api('save', data, d.submit);
    if (ok) { edit = null; render(); toast('Tersimpan'); }
  }
  else if (d.print) printReceipt(d.print);
  else if ('pdf' in d) print();
  else if ('csv' in d) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeffsep=;\n' + table.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n')], { type: 'text/csv' }));
    a.download = rep.type + '.csv'; a.click();
  }
});
document.addEventListener('input', e => {
  if (e.target.id === 'q') { flt.q = e.target.value; $('#menus').innerHTML = menuCards(); }
  if (e.target.id === 'bayar') { saleId = uid(); change(); }
});
document.addEventListener('change', e => {
  if (e.target.id === 'metode') { saleId = uid(); $('#bayar').value = ''; change(); }
  if (['type','from','to'].includes(e.target.id)) { rep[e.target.id] = e.target.value; render(); }
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
render();
if (store.get('url')) api('load').then(render);
else { page = 'Pengaturan'; render(); }
