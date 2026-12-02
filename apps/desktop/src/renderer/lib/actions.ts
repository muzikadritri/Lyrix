import { plainFromSynced, toLrc, type Lyrics } from '@lyrix/shared';
import { bridge, isNative, type LocalAudioFile } from './bridge';
import { player } from './player';
import { toast } from './toast';

export async function openAudioFile() {
  if (!isNative) {
    toast('Opening local files needs the Lyrix desktop app', { tone: 'error' });
    return;
  }
  try {
    const path = await bridge.media.pickAudioFile();
    if (path) await openAudioPath(path);
  } catch {
    toast("That file couldn't be opened", { tone: 'error' });
  }
}

export async function openAudioPath(path: string) {
  if (!bridge.media.isAudioPath(path)) {
    toast('Drop an MP3, M4A, FLAC, WAV or OGG file', { tone: 'error' });
    return;
  }
  try {
    const file = await bridge.media.readAudioFile(path);
    if (file) playLocal(file);
  } catch (err) {
    toast(typeof err === 'string' ? err : "That file couldn't be opened", { tone: 'error' });
  }
}

export function playLocal(file: LocalAudioFile) {
  void player.openLocal(file);
  toast(`Playing “${file.title}” from your PC`);
}


export async function copyLyrics(lyrics: Lyrics | null, title: string, synced = false) {
  if (!lyrics) return;
  const text = synced && lyrics.synced ? toLrc(lyrics.synced) : (lyrics.plain ?? (lyrics.synced ? plainFromSynced(lyrics.synced) : ''));
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    toast(synced ? 'Synced lyrics (LRC) copied' : `Lyrics for “${title}” copied`, { tone: 'success' });
  } catch {
    toast("Couldn't access the clipboard", { tone: 'error' });
  }
}
