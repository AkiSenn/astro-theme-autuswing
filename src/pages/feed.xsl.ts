import type { APIRoute } from 'astro';
import { site } from '../site.config';
import { mountPath } from '../lib/deployment.mjs';
import { xml } from '../lib/feeds';

export const GET: APIRoute = () => {
  const isEn = String(site.language || '').toLowerCase().startsWith('en');
  const home = mountPath('/');
  const labels = isEn
    ? {
        badge: 'RSS / Atom Feed',
        hint: 'This is a standard syndication feed. Copy the address below into Follow, NetNewsWire, Inoreader, or any RSS reader to subscribe.',
        copy: 'Copy Feed URL',
        failed: 'Select and copy the address manually',
        copied: 'Copied!',
        home: 'Visit website',
        latest: 'Recent entries',
        read: 'Read post',
      }
    : {
        badge: 'RSS / Atom 订阅源',
        hint: '这是一个标准订阅源。点击下方按钮复制地址，粘贴进 Follow、NetNewsWire、Inoreader 或任意 RSS 阅读器即可自动追踪更新。',
        copy: '复制订阅地址',
        failed: '请手动复制上方地址',
        copied: '已复制',
        home: '访问博客首页',
        latest: '最新文章',
        read: '阅读全文',
      };

  const xsl = `<?xml version="1.0" encoding="utf-8"?>
<xsl:stylesheet version="1.0"
  xmlns:xsl="http://www.w3.org/1999/XSL/Transform"
  xmlns:atom="http://www.w3.org/2005/Atom"
  xmlns:dc="http://purl.org/dc/elements/1.1/">
  <xsl:output method="html" version="1.0" encoding="UTF-8" indent="yes"/>
  <xsl:template match="/">
    <html lang="${xml(site.language)}">
      <head>
        <meta charset="utf-8"/>
        <meta name="viewport" content="width=device-width, initial-scale=1"/>
        <title>
          <xsl:value-of select="/rss/channel/title | /atom:feed/atom:title"/> · ${xml(labels.badge)}
        </title>
        <style>
          :root {
            --paper: #f6f5f1;
            --surface: #fdfcf9;
            --text: #29382f;
            --muted: #5d6b60;
            --line: #dcded5;
            --green: #4c6855;
            --green-soft: #e5ecdf;
            --shadow: 0 2px 10px rgba(41, 56, 47, 0.05), 0 8px 24px rgba(41, 56, 47, 0.04);
          }
          @media (prefers-color-scheme: dark) {
            :root {
              --paper: #151d18;
              --surface: #1d2821;
              --text: #e1e9df;
              --muted: #aab7a8;
              --line: #37463b;
              --green: #a6c497;
              --green-soft: #2a3c2e;
              --shadow: 0 4px 16px rgba(0, 0, 0, 0.25);
            }
          }
          * { box-sizing: border-box; }
          body {
            margin: 0;
            padding: 36px 20px 64px;
            background: var(--paper);
            color: var(--text);
            font: 15px/1.75 "Segoe UI", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
          }
          .wrap { max-width: 780px; margin: 0 auto; }
          .hero {
            background: var(--surface);
            border: 1px solid var(--line);
            border-radius: 18px;
            padding: 28px;
            box-shadow: var(--shadow);
          }
          .hero-top {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            flex-wrap: wrap;
            margin-bottom: 12px;
          }
          .badge {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            padding: 3px 12px;
            border-radius: 999px;
            background: var(--green-soft);
            color: var(--green);
            font-size: 12px;
            font-weight: 600;
          }
          .home-link {
            font-size: 13px;
            font-weight: 600;
            color: var(--green);
            text-decoration: none;
          }
          .home-link:hover { text-decoration: underline; text-underline-offset: 4px; }
          h1 { margin: 0 0 8px; font-size: clamp(24px, 3vw, 30px); line-height: 1.35; }
          .desc { margin: 0 0 14px; color: var(--muted); }
          .hint {
            margin: 0 0 18px;
            padding: 12px 16px;
            border-radius: 10px;
            background: var(--paper);
            border: 1px solid var(--line);
            font-size: 13px;
            color: var(--muted);
          }
          .feed-bar {
            display: flex;
            gap: 10px;
            flex-wrap: wrap;
            align-items: center;
          }
          .feed-url {
            flex: 1 1 240px;
            min-width: 0;
            padding: 9px 14px;
            border-radius: 10px;
            border: 1px solid var(--line);
            background: var(--paper);
            color: var(--text);
            font: 13px/1.4 "Cascadia Code", Consolas, monospace;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
          }
          .copy-btn {
            min-height: 40px;
            padding: 0 18px;
            border-radius: 10px;
            border: 1px solid var(--green);
            background: var(--green);
            color: #fdfcf9;
            font-size: 13px;
            font-weight: 600;
            cursor: pointer;
          }
          @media (prefers-color-scheme: dark) {
            .copy-btn { color: #151d18; }
          }
          .copy-btn:hover { opacity: 0.92; }
          h2 {
            margin: 34px 0 14px;
            font-size: 18px;
            font-weight: 650;
            color: var(--text);
          }
          .list { display: grid; gap: 14px; }
          .card {
            display: block;
            padding: 20px 22px;
            border-radius: 16px;
            border: 1px solid var(--line);
            background: var(--surface);
            box-shadow: var(--shadow);
            text-decoration: none;
            color: inherit;
          }
          .card:hover { border-color: var(--green); }
          .card h3 { margin: 0 0 6px; font-size: 17px; line-height: 1.5; color: var(--text); }
          .card:hover h3 { color: var(--green); }
          .meta { font-size: 12px; color: var(--muted); margin-bottom: 8px; }
          .excerpt { margin: 0; font-size: 14px; color: var(--muted); line-height: 1.75; }
        </style>
      </head>
      <body>
        <main class="wrap">
          <section class="hero">
            <div class="hero-top">
              <span class="badge">${xml(labels.badge)}</span>
              <a class="home-link" href="${xml(home)}">${xml(labels.home)} →</a>
            </div>
            <h1><xsl:value-of select="/rss/channel/title | /atom:feed/atom:title"/></h1>
            <xsl:if test="/rss/channel/description">
              <p class="desc"><xsl:value-of select="/rss/channel/description"/></p>
            </xsl:if>
            <p class="hint">${xml(labels.hint)}</p>
            <div class="feed-bar">
              <code class="feed-url" id="feed-url"></code>
              <button class="copy-btn" type="button" id="copy-feed">${xml(labels.copy)}</button>
            </div>
          </section>

          <h2>${xml(labels.latest)}</h2>
          <div class="list">
            <xsl:for-each select="/rss/channel/item">
              <a class="card">
                <xsl:attribute name="href"><xsl:value-of select="link"/></xsl:attribute>
                <h3><xsl:value-of select="title"/></h3>
                <div class="meta">
                  <xsl:value-of select="pubDate"/>
                  <xsl:if test="dc:creator"> · <xsl:value-of select="dc:creator"/></xsl:if>
                </div>
                <p class="excerpt"><xsl:value-of select="description"/></p>
              </a>
            </xsl:for-each>
            <xsl:for-each select="/atom:feed/atom:entry">
              <a class="card">
                <xsl:attribute name="href"><xsl:value-of select="atom:link/@href"/></xsl:attribute>
                <h3><xsl:value-of select="atom:title"/></h3>
                <div class="meta">
                  <xsl:value-of select="substring(atom:published, 1, 10)"/>
                </div>
                <p class="excerpt"><xsl:value-of select="atom:summary"/></p>
              </a>
            </xsl:for-each>
          </div>
        </main>
        <script><![CDATA[
          (function () {
            var box = document.getElementById('feed-url');
            var btn = document.getElementById('copy-feed');
            if (box) box.textContent = location.href;
            if (btn) {
              var orig = btn.textContent;
              btn.addEventListener('click', function () {
                function failed() {
                  btn.textContent = ${JSON.stringify(labels.failed)};
                  setTimeout(function () { btn.textContent = orig; }, 3000);
                }
                if (navigator.clipboard && navigator.clipboard.writeText) {
                  navigator.clipboard.writeText(location.href).then(function () {
                    btn.textContent = ${JSON.stringify(labels.copied)};
                    setTimeout(function () { btn.textContent = orig; }, 1800);
                  }, failed);
                } else failed();
              });
            }
          })();
        ]]></script>
      </body>
    </html>
  </xsl:template>
</xsl:stylesheet>
`;

  return new Response(xsl, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
