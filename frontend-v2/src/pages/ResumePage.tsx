import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import MainLayout from '../layouts/MainLayout';
import { BACKEND_API_BASE_URL } from '../lib/config';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerSrc;

export default function ResumePage() {
  const resumeUrl = `${BACKEND_API_BASE_URL}/static/ian_randman_resume.pdf`;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(0);
  const [error, setError] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;
    const updateWidth = () => {
      if (el.clientWidth > 0) setContainerWidth(el.clientWidth);
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!containerWidth || !canvasRef.current) return undefined;
    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;

    pdfjsLib
      .getDocument({ url: resumeUrl })
      .promise.then((pdf) => pdf.getPage(1))
      .then((page) => {
        if (cancelled || !canvasRef.current) return;
        const baseViewport = page.getViewport({ scale: 1 });
        const scale = containerWidth / baseViewport.width;
        const dpr = window.devicePixelRatio || 1;
        const viewport = page.getViewport({ scale: scale * dpr });

        const canvas = canvasRef.current;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.style.width = `${containerWidth}px`;
        canvas.style.height = `${Math.floor(baseViewport.height * scale)}px`;

        renderTask = page.render({ canvasContext: ctx, viewport, canvas });
        return renderTask.promise;
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [resumeUrl, containerWidth]);

  return (
    <MainLayout title="Resume">
      <article className="post" id="resume">
        <header>
          <div className="title">
            <h2 data-testid="heading">
              <Link to="/resume">Resume</Link>
            </h2>
          </div>
        </header>

        <div ref={containerRef} className="w-full mb-4">
          {error ? (
            <iframe
              src={resumeUrl}
              title="Ian Randman Resume"
              className="w-full border border-black/15"
              style={{ height: '80vh', minHeight: 600 }}
            />
          ) : (
            <canvas ref={canvasRef} className="block mx-auto max-w-full" />
          )}
        </div>

        <p>
          <a
            href={resumeUrl}
            className="button"
            style={{ marginLeft: 0 }}
            download="ian_randman_resume.pdf"
          >
            Download
          </a>
        </p>
      </article>
    </MainLayout>
  );
}
