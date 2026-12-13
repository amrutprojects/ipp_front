import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Modal } from '../../../components/ui';
import { officerApi } from './api';
import { Badge, Callout, ForWhom, Wrap } from './common';
import { useShowNames } from './hooks';
import { auditorLabel } from './labels';
import type { ApplicationDocument, DocumentFile } from './types';
import { errorText, fileSize } from './utils';

type UploadedDocument = ApplicationDocument & { file: DocumentFile };
const isUploaded = (d: ApplicationDocument): d is UploadedDocument => !!d.file;

/* Object URL of one document (GET …/documents/:code); revoked when it is no longer shown. */
function useDocumentUrl(applicationId: string, doc: UploadedDocument) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { code } = doc;
  const { mime, uploadedAt } = doc.file;
  useEffect(() => {
    const abort = new AbortController();
    let objectUrl: string | null = null;
    setUrl(null);
    setError(null);
    officerApi
      .documentBlob(applicationId, code, abort.signal)
      .then((b) => {
        if (abort.signal.aborted) return;
        objectUrl = URL.createObjectURL(new Blob([b], { type: mime }));
        setUrl(objectUrl);
      })
      .catch((e: unknown) => {
        if (!abort.signal.aborted) setError(errorText(e));
      });
    return () => {
      abort.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
    /* uploadedAt: a corrected document is another file under the same code. */
  }, [applicationId, code, mime, uploadedAt, attempt]);
  return { url, error, retry: () => setAttempt((n) => n + 1) };
}

/* The zoom of the viewer, in %: 100 = fitted in the box, as it opens. */
export const ZOOM_LEVELS = [50, 75, 100, 125, 150, 200, 250, 300] as const;
const zoomStep = (zoom: number, by: 1 | -1) =>
  by > 0 ? (ZOOM_LEVELS.find((z) => z > zoom) ?? zoom) : ([...ZOOM_LEVELS].reverse().find((z) => z < zoom) ?? zoom);
const canZoom = (file: DocumentFile) => file.mime === 'application/pdf' || file.mime.startsWith('image/');

/*
 * An image zoomed from the size it has fitted in the box (measured once loaded at 100%), so 200% is twice what was seen.
 * Before it is measured, a zoom is a share of the box's width.
 */
function ZoomedImage({ url, file, zoom }: { url: string; file: DocumentFile; zoom: number }) {
  const ref = useRef<HTMLImageElement>(null);
  const [fit, setFit] = useState<{ w: number; h: number } | null>(null);
  const measure = () => {
    const img = ref.current;
    if (img && zoom === 100 && img.clientWidth) setFit({ w: img.clientWidth, h: img.clientHeight });
  };
  const free: CSSProperties = { maxWidth: 'none', maxHeight: 'none' };
  const style: CSSProperties | undefined =
    zoom === 100 ? undefined : fit ? { ...free, width: (fit.w * zoom) / 100, height: (fit.h * zoom) / 100 } : { ...free, width: `${zoom}%` };
  return <img ref={ref} className="doc-view-img oa-doc-media" src={url} alt={file.name} style={style} onLoad={measure} />;
}

/* PDF, image or video in place (as the panel's document viewer shows them); anything else can only be downloaded. */
function DocumentView({ url, file, zoom }: { url: string; file: DocumentFile; zoom: number }) {
  /* A PDF is zoomed by its frame's size: the browser's viewer fits the page to the wider (or narrower) frame, sharp. */
  if (file.mime === 'application/pdf')
    return (
      <iframe
        className="doc-view-pdf oa-doc-frame"
        src={url}
        title={file.name}
        style={zoom === 100 ? undefined : { width: `${zoom}%`, height: zoom > 100 ? `calc(68vh * ${zoom / 100})` : '68vh' }}
      />
    );
  if (file.mime.startsWith('image/')) return <ZoomedImage key={url} url={url} file={file} zoom={zoom} />;
  if (file.mime.startsWith('video/')) return <video className="doc-view-video oa-doc-media" src={url} controls aria-label={file.name} />;
  return (
    <Callout tone="info" title="No preview for this kind of file. ">
      Download it to open it.
    </Callout>
  );
}

function VerifiedMark({ doc }: { doc: ApplicationDocument }) {
  const names = useShowNames();
  if (!doc.file) return <span className="muted">—</span>;
  if (!doc.verified) return <Badge tone="amber">Not verified</Badge>;
  return (
    <>
      <Badge tone="green">Verified</Badge>
      {doc.verifiedBy ? <div className="muted fs12">by {auditorLabel(doc.verifiedBy, names)}</div> : null}
    </>
  );
}

/* One document at a time, with Previous / Next (buttons or the arrow keys) through every uploaded one. */
function DocumentPreview({
  applicationId,
  docs,
  index,
  onIndex,
  onClose,
}: {
  applicationId: string;
  docs: UploadedDocument[];
  index: number;
  onIndex: (index: number) => void;
  onClose: () => void;
}) {
  const doc = docs[index]!;
  const { url, error, retry } = useDocumentUrl(applicationId, doc);
  const last = docs.length - 1;
  /* Each document opens fitted (100%). */
  const [zoom, setZoom] = useState(100);
  const zoomable = canZoom(doc.file);
  const go = (to: number) => {
    setZoom(100);
    onIndex(to);
  };
  const goRef = useRef(go);
  goRef.current = go;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      /* The arrow keys belong to a playing video. */
      if (e.target instanceof HTMLVideoElement) return;
      if (e.key === 'ArrowLeft' && index > 0) goRef.current(index - 1);
      if (e.key === 'ArrowRight' && index < last) goRef.current(index + 1);
      /* + / − zoom in and out, 0 goes back to 100%. */
      if (zoomable && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key === '+' || e.key === '=') setZoom((z) => zoomStep(z, 1));
        else if (e.key === '-' || e.key === '_') setZoom((z) => zoomStep(z, -1));
        else if (e.key === '0') setZoom(100);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [index, last, zoomable]);

  return (
    <Modal wide title={`${doc.name} — ${index + 1} of ${docs.length}`} onClose={onClose} closeLabel="Close">
      {zoomable ? (
        <div className="oa-doc-zoom" role="group" aria-label="Zoom">
          <button type="button" className="btn ghost sm" onClick={() => setZoom((z) => zoomStep(z, -1))} disabled={zoom <= ZOOM_LEVELS[0]} aria-label="Zoom out" title="Zoom out (−)">
            −
          </button>
          <button
            type="button"
            className="btn ghost sm oa-doc-zoom-level"
            onClick={() => setZoom(100)}
            disabled={zoom === 100}
            aria-label={`Zoom ${zoom}%: back to 100%`}
            title="Back to 100% (0)"
          >
            {zoom}%
          </button>
          <button
            type="button"
            className="btn ghost sm"
            onClick={() => setZoom((z) => zoomStep(z, 1))}
            disabled={zoom >= ZOOM_LEVELS[ZOOM_LEVELS.length - 1]}
            aria-label="Zoom in"
            title="Zoom in (+)"
          >
            +
          </button>
        </div>
      ) : null}
      <div className={zoom === 100 ? 'oa-doc-body' : 'oa-doc-body zoomed'}>
        {error ? (
          <Callout tone="err" title="The document could not be opened. ">
            {error}{' '}
            <button type="button" className="btn ghost sm" onClick={retry}>
              Retry
            </button>
          </Callout>
        ) : !url ? (
          <p className="muted" role="status" aria-busy="true">
            Loading document…
          </p>
        ) : (
          <DocumentView url={url} file={doc.file} zoom={zoomable ? zoom : 100} />
        )}
      </div>
      <div className="actions">
        <div className="row">
          <button type="button" className="btn ghost" disabled={index === 0} onClick={() => go(index - 1)} aria-label="Previous document">
            ‹ Previous
          </button>
          <button type="button" className="btn ghost" disabled={index >= last} onClick={() => go(index + 1)} aria-label="Next document">
            Next ›
          </button>
        </div>
        <div className="row">
          <VerifiedMark doc={doc} />
          {url ? (
            <a className="btn" href={url} download={doc.file.name}>
              Download
            </a>
          ) : null}
        </div>
      </div>
    </Modal>
  );
}

/* The documents of the form: the IPP Auditor has checked them; each file is fetched when it is opened. */
export default function DocumentsCard({ applicationId, documents }: { applicationId: string; documents: ApplicationDocument[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [failure, setFailure] = useState('');
  const uploaded = documents.filter(isUploaded);
  const verified = uploaded.filter((d) => d.verified).length;

  const download = async (doc: UploadedDocument) => {
    setDownloading(doc.code);
    setFailure('');
    try {
      await officerApi.downloadDocument(applicationId, doc.code, doc.file.name);
    } catch (err) {
      setFailure(`Could not download ${doc.name}: ${errorText(err)}`);
    } finally {
      setDownloading(null);
    }
  };

  return (
    <section className="card oa-card" aria-label="Documents">
      <div className="oa-card-h">
        <h3>Documents</h3>
        <span className="muted">
          {verified} of {uploaded.length} uploaded verified
        </span>
      </div>
      <div className="oa-card-b">
        {failure ? <Callout tone="err">{failure}</Callout> : null}
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th scope="col">Document</th>
                <th scope="col">File</th>
                <th scope="col">Verified</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {documents.length === 0 ? (
                <tr>
                  <td colSpan={4} className="muted">
                    No documents in this form.
                  </td>
                </tr>
              ) : (
                documents.map((d) => (
                  <tr key={d.code}>
                    <td>
                      <Wrap min={96}>
                        {d.name}
                        {d.required ? <span className="muted fs12"> (required)</span> : null}
                        {d.kind === 'VIDEO' ? <span className="muted fs12"> · video</span> : null}
                      </Wrap>
                    </td>
                    <td>
                      {d.file ? (
                        <Wrap min={96}>
                          <span className="oa-break">{d.file.name}</span>
                          <div className="muted fs12">{fileSize(d.file.size)}</div>
                        </Wrap>
                      ) : (
                        <span className="muted">Not uploaded</span>
                      )}
                    </td>
                    <td>
                      <Wrap min={104}>
                        <VerifiedMark doc={d} />
                      </Wrap>
                    </td>
                    <td>
                      {isUploaded(d) ? (
                        <div className="oa-row-actions">
                          <button type="button" className="btn ghost sm" onClick={() => setOpen(uploaded.findIndex((x) => x.code === d.code))}>
                            Preview
                            <ForWhom>{d.name}</ForWhom>
                          </button>
                          <button type="button" className="btn ghost sm" disabled={downloading === d.code} onClick={() => void download(d)}>
                            {downloading === d.code ? 'Downloading…' : 'Download'}
                            <ForWhom>{d.name}</ForWhom>
                          </button>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      {open !== null && uploaded[open] ? (
        <DocumentPreview applicationId={applicationId} docs={uploaded} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />
      ) : null}
    </section>
  );
}
