// Hides ad boxes the network rules cannot stop, using the same cosmetic rules as desktop Cue.
import { injectCosmetics } from '@ghostery/adblocker-webextension-cosmetics';
injectCosmetics(window, true);
