import React, { useEffect, useMemo, useRef } from 'react';
import { StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';
import script from './world/bundle';
import { racePoster, nightPoster } from './world/posters';

type WorldProps = {
  stop: number;
  progress: number;
  heading: number | null;
  cue: number;
  onBearing: (degrees: number) => void;
  /** Current bearing (compass degrees) of the cue's subject: the galloping horses, or the night landmark. ~10 fps. */
  onTarget?: (degrees: number) => void;
  /** When heading is null, smoothly turn the view to track the target (simulator demo). */
  follow?: boolean;
  /** Fired once when a touch drag cancels follow. */
  onManual?: () => void;
};

function toState({ progress, heading, cue, follow }: Pick<WorldProps, 'progress' | 'heading' | 'cue' | 'follow'>) {
  return {
    follow: follow === true,
    progress: Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0,
    heading: heading !== null && Number.isFinite(heading) ? ((heading % 360) + 360) % 360 : null,
    cue: Number.isFinite(cue) ? Math.max(0, Math.min(3, Math.floor(cue))) : 0,
  };
}

function documentFor(stop: number, state: ReturnType<typeof toState>) {
  const poster = stop === 1 ? nightPoster : racePoster;
  return `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>
  * { box-sizing:border-box }
  html,body,#world{width:100%;height:100%;margin:0;overflow:hidden;overscroll-behavior:none}
  #world{position:relative;isolation:isolate;touch-action:none;background:
    radial-gradient(ellipse at 53% 52%,#172447 0%,#101831 34%,#070d1d 77%)}
  #world canvas,#poster{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none}
  #poster{display:none;background:url('${poster}') center/cover no-repeat}
  #world.fallback #poster{display:block}
  #world .ink{pointer-events:none}
</style></head><body><div id="world"><div id="poster"></div></div>
<script>window.__waywhimInitial=${JSON.stringify({stop, ...state})};</script>
<script>${script}</script></body></html>`;
}

export default function World({ stop, progress, heading, cue, onBearing, onTarget, follow, onManual }: WorldProps) {
  const webView = useRef<WebView<unknown>>(null);
  const state = toState({ progress, heading, cue, follow });
  const handlers = useRef({ onBearing, onTarget, onManual });
  handlers.current = { onBearing, onTarget, onManual };
  const latest = useRef(state);
  latest.current = state;
  const scene = stop === 1 ? 1 : 0;
  const source = useMemo(() => ({ html: documentFor(scene, latest.current) }), [scene]);

  function sync() {
    webView.current?.injectJavaScript(
      `window.__updateWaywhim?.(${JSON.stringify(latest.current)});true;`,
    );
  }

  useEffect(() => {
    sync();
  }, [state.progress, state.heading, state.cue, state.follow, source]);

  return (
    <WebView<unknown>
      ref={webView}
      source={source}
      style={styles.world}
      containerStyle={styles.container}
      originWhitelist={['*']}
      javaScriptEnabled
      scrollEnabled={false}
      bounces={false}
      overScrollMode="never"
      showsVerticalScrollIndicator={false}
      showsHorizontalScrollIndicator={false}
      onMessage={({ nativeEvent: { data } }) => {
        if (data === 'waywhim-ready') {
          sync();
        } else if (data.startsWith('bearing:')) {
          const bearing = Number(data.slice(8));
          if (Number.isFinite(bearing)) handlers.current.onBearing(bearing);
        } else if (data.startsWith('target:')) {
          const target = Number(data.slice(7));
          if (Number.isFinite(target)) handlers.current.onTarget?.(target);
        } else if (data === 'manual') {
          handlers.current.onManual?.();
        }
      }}
    />
  );
}

const styles = StyleSheet.create({
  world: { flex: 1, backgroundColor: 'transparent' },
  container: { flex: 1, backgroundColor: 'transparent' },
});
