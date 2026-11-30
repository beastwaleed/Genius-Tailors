import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import './MarkdownRenderer.css';

/**
 * Universal Markdown Renderer for Genius Tailors articles
 * Supports: Headings (H1-H4), tables, lists, blockquotes, CTAs, links, images with captions.
 */
export default function MarkdownRenderer({ content, className = '' }) {
  if (!content || !content.trim()) {
    return (
      <div className="markdown-empty-state">
        <p>Your formatted article preview will appear here in real-time as you type or paste Markdown.</p>
      </div>
    );
  }

  return (
    <div className={`gt-markdown-article ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          table: ({ node, ...props }) => (
            <div className="gt-table-container">
              <table className="gt-markdown-table" {...props} />
            </div>
          ),
          a: ({ node, href, children, ...props }) => {
            const isExternal = href && (href.startsWith('http://') || href.startsWith('https://')) && !href.includes('geniustailors.com');
            return (
              <a
                href={href}
                target={isExternal ? '_blank' : undefined}
                rel={isExternal ? 'noopener noreferrer' : undefined}
                className="gt-markdown-link"
                {...props}
              >
                {children}
              </a>
            );
          },
          img: ({ node, src, alt, ...props }) => (
            <figure className="gt-markdown-figure">
              <img
                src={src}
                alt={alt || 'Genius Tailors article illustration'}
                loading="lazy"
                className="gt-markdown-img"
                {...props}
              />
              {alt && <figcaption className="gt-markdown-caption">{alt}</figcaption>}
            </figure>
          ),
          blockquote: ({ node, children, ...props }) => (
            <blockquote className="gt-markdown-blockquote" {...props}>
              {children}
            </blockquote>
          )
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
