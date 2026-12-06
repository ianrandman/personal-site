import { useState } from 'react';
import { Link } from 'react-router-dom';
import MainLayout from '../layouts/MainLayout';
import { pressArticles } from '../data/press';

export default function PressPage() {
  const [audioFallbacks, setAudioFallbacks] = useState<Record<string, string>>({});

  return (
    <MainLayout title="Press">
      <article className="post" id="press">
        <header>
          <div className="title">
            <h2 data-testid="heading">
              <Link to="/press">Press</Link>
            </h2>
          </div>
        </header>

        {pressArticles.map((article) => (
          <div key={article.url}>
            <div
              onClick={() => window.open(article.url, '_blank', 'noopener,noreferrer')}
              role="link"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  window.open(article.url, '_blank', 'noopener,noreferrer');
                }
              }}
              className="border border-[#f4f4f4] rounded-[0.375rem] overflow-hidden cursor-pointer bg-[#f4f4f4]"
            >
              <img
                src={article.image_url}
                alt={article.title}
                loading="lazy"
                className="w-full h-auto block"
                onError={(e) => {
                  if (
                    article.image_archive_url &&
                    e.currentTarget.src !== article.image_archive_url
                  ) {
                    e.currentTarget.src = article.image_archive_url;
                  }
                }}
              />
              <div className="p-4 bg-[#f4f4f4]">
                <p
                  className="font-bold text-[#3c3b3b] m-0"
                  style={{ fontSize: '1.25rem', lineHeight: 1.25 }}
                >
                  {article.title}
                </p>
                {article.subtitle && (
                  <p
                    className="text-[#646464] m-0 mt-1"
                    style={{ fontSize: '1rem', lineHeight: 1.35 }}
                  >
                    {article.subtitle}
                  </p>
                )}
                <p className="text-[#646464] mt-2 mb-3">
                  {article.organization}
                  <br />
                  {new Date(article.date).toDateString()}
                </p>

                {article.mp3_url && (
                  <div className="mb-3" onClick={(e) => e.stopPropagation()}>
                    <audio
                      controls
                      className="w-full"
                      src={audioFallbacks[article.mp3_url] || article.mp3_url}
                      onError={() => {
                        if (
                          article.mp3_archive_url &&
                          !audioFallbacks[article.mp3_url!]
                        ) {
                          setAudioFallbacks((prev) => ({
                            ...prev,
                            [article.mp3_url!]: article.mp3_archive_url!,
                          }));
                        }
                      }}
                    />
                  </div>
                )}

                <a
                  href={article.url}
                  target="_blank"
                  rel="noreferrer"
                  className="button"
                  style={{ marginLeft: 0 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  See the news
                </a>
              </div>
            </div>
            <hr />
          </div>
        ))}
      </article>
    </MainLayout>
  );
}
