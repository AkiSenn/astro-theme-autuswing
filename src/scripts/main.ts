import { initAppearance } from './appearance';
import { initResponsive } from './responsive';
import { initSearch } from './search';
import { initBookmarks } from './bookmarks';
import { initArticleReferences } from './article-references';
import { initReaderSettings } from './reader-settings';
import { initReading } from './reading';
import { initMedia } from './media';
import { initPwa } from './pwa';
import { initDialogs } from './dialogs';
import { initBrand } from './brand';
import { initPageExit } from './page-exit';
import { initShortcuts } from './shortcuts';
import { isLiveSite } from './helpers';
for (const init of [
  initAppearance,
  initDialogs,
  initReaderSettings,
  initBookmarks,
  initArticleReferences,
  initReading,
  initResponsive,
  initSearch,
  initMedia,
  initBrand,
  initPageExit,
  initShortcuts,
  initPwa,
]) {
  try {
    init();
  } catch (error) {
    console.error('AutuSwing enhancement failed', error);
  }
}
import './runtime.js';
import './statistics.js';
import './analytics.js';
import './prefetch.js';
if (isLiveSite() && document.querySelector('#comments')) import('./comments.js');
