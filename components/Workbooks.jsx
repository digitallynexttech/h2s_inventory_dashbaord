'use client';

import { useEffect, useState } from 'react';
import { requestApi } from './http.js';

function columnName(index) {
  let name = '';
  for (let i = index + 1; i > 0; i = Math.floor((i - 1) / 26)) name = String.fromCharCode(65 + (i - 1) % 26) + name;
  return name;
}

export default function Workbooks({ canUpload }) {
  const [books, setBooks] = useState([]);
  const [bookId, setBookId] = useState('');
  const [details, setDetails] = useState(null);
  const [tab, setTab] = useState(null);
  const [result, setResult] = useState(null);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [uploadStatus, setUploadStatus] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [uploading, setUploading] = useState(false);

  function selectBook(id) {
    setBookId(id);
    setDetails(null);
    setTab(null);
    setResult(null);
    setSearch('');
    setQuery('');
    setPage(1);
    setError('');
  }

  useEffect(() => {
    const aborter = new AbortController();
    requestApi('/workbooks', { signal: aborter.signal }).then(({ workbooks }) => {
      setBooks(workbooks);
      selectBook(workbooks[0]?.id || '');
      setLoading(false);
    }).catch(err => {
      if (err.name !== 'AbortError') {
        setLoading(false);
        setError(err.message);
      }
    });
    return () => aborter.abort();
  }, []);

  useEffect(() => {
    if (!bookId) return;
    const aborter = new AbortController();
    requestApi('/workbooks/' + encodeURIComponent(bookId), { signal: aborter.signal }).then(info => {
      setDetails(info);
      setTab(info.tabs[0]?.position ?? null);
    }).catch(err => { if (err.name !== 'AbortError') setError(err.message); });
    return () => aborter.abort();
  }, [bookId]);

  useEffect(() => {
    if (!bookId || tab === null) return;
    const aborter = new AbortController();
    const params = new URLSearchParams({ q: query, page });
    setResult(null);
    setError('');
    requestApi('/workbooks/' + encodeURIComponent(bookId) + '/' + tab + '?' + params, { signal: aborter.signal })
      .then(setResult).catch(err => { if (err.name !== 'AbortError') setError(err.message); });
    return () => aborter.abort();
  }, [bookId, tab, query, page]);

  async function upload(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = new FormData(form).get('file');
    if (!file?.size) return;
    setUploadStatus('');
    setUploadError('');
    if (file.size > 4 * 1024 * 1024) {
      setUploadError('Choose a spreadsheet up to 4 MB.');
      return;
    }
    setUploading(true);
    try {
      const { id, created } = await requestApi('/workbooks', {
        method: 'POST', body: file, headers: { 'X-H2S-Filename': encodeURIComponent(file.name) }
      });
      const { workbooks } = await requestApi('/workbooks');
      setBooks(workbooks);
      if (id !== bookId) selectBook(id);
      form.reset();
      setUploadStatus(created ? 'Workbook imported.' : 'This workbook was already imported.');
    } catch (err) {
      setUploadError(err.message);
    } finally {
      setUploading(false);
    }
  }

  return (
    <>
      {canUpload && <section className="work-card file-panel">
        <div className="work-lead"><div><h3>Upload a workbook</h3><p>Import an Excel or CSV file up to 4 MB.</p></div></div>
        <form className="work-form" onSubmit={upload}>
          <label className="work-field">Spreadsheet<input className="work-control" type="file" name="file" accept=".xlsx,.csv" required /></label>
          <button className="work-primary" type="submit" disabled={uploading}>{uploading ? 'Importing…' : 'Upload workbook'}</button>
          {uploadError && <p className="sign-error" role="alert">{uploadError}</p>}
          {uploadStatus && <p role="status">{uploadStatus}</p>}
        </form>
      </section>}
      <section className="work-card">
        <div className="work-lead">
          <div><h3>{details?.book.name || 'Workbook library'}</h3>
            {details && <p>{details.book.kind === 'google' ? 'Google Sheets seed' : 'Uploaded spreadsheet'} · {details.tabs.length} worksheets</p>}</div>
        </div>
        {error && <p className="sign-error" role="alert">{error}</p>}
        {loading && <p role="status">Loading workbooks…</p>}
        {!loading && books.length === 0 && !error && <p>No workbooks have been imported.</p>}
        {books.length > 0 && <div className="book-switcher">
          <label htmlFor="workbook-picker">Workbook</label>
          <select className="work-control" id="workbook-picker" value={bookId} onChange={event => selectBook(event.target.value)}>
            {books.map(book => <option key={book.id} value={book.id}>{book.name}{book.kind === 'google' ? ' · Google Sheets' : ''}</option>)}
          </select>
        </div>}
        {details && <div className="sheet-tabs" aria-label="Worksheets">
          {details.tabs.map(sheet => <button key={sheet.position} className="work-button" type="button" aria-pressed={sheet.position === tab}
            onClick={() => { if (sheet.position !== tab) { setTab(sheet.position); setSearch(''); setQuery(''); setPage(1); } }}>
            {sheet.name.trim()}
          </button>)}
        </div>}
        {tab !== null && <form className="sheet-toolbar" onSubmit={event => { event.preventDefault(); setQuery(search); setPage(1); }}>
          <input type="search" className="work-control" placeholder="Search this worksheet" aria-label="Search this worksheet" maxLength={150}
            value={search} onChange={event => setSearch(event.target.value)} />
          <button type="submit" className="work-button">Search</button>
        </form>}
        {tab !== null && !result && !error && <p role="status">Loading worksheet…</p>}
        {result && <Worksheet result={result} query={query} setPage={setPage} />}
      </section>
    </>
  );
}

function Worksheet({ result, query, setPage }) {
  const { tab, header, rows, total, page, pageCount } = result;
  if (!rows.length) return <p>{query ? 'No rows match your search.' : 'This worksheet has no data rows.'}</p>;
  const columns = Array.from({ length: tab.columnCount }, (_, column) => column);
  return (
    <>
      <div className="sheet-scroll" tabIndex={0} aria-label={tab.name.trim() + ' worksheet'}>
        <table className="sheet-table">
          <thead><tr><th scope="col">Row</th>{columns.map(column => <th key={column} scope="col">{header?.cells[column]?.display.trim() || columnName(column)}</th>)}</tr></thead>
          <tbody>{rows.map(row => <tr key={row.number}><th scope="row">{row.number}</th>
            {columns.map(column => <td key={column} title={row.cells[column]?.formula}>{row.cells[column]?.display ?? ''}</td>)}
          </tr>)}</tbody>
        </table>
      </div>
      <div className="sheet-footer">
        <span>{total} rows · Page {page} of {pageCount}</span>
        <div>
          <button type="button" className="work-button" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <button type="button" className="work-button" disabled={page >= pageCount} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      </div>
    </>
  );
}
