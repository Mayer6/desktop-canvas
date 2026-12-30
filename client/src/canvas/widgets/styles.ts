// Injected once per document. Widgets are scoped under .cdw-root.
export const widgetCSS = `
.cdw-root{position:absolute;inset:0;overflow:visible;font-family:"Microsoft YaHei UI","Microsoft YaHei","PingFang SC","Segoe UI",sans-serif;user-select:none;-webkit-user-select:none;white-space:normal;line-height:normal;text-align:left}
.cdw-root[data-noinput="1"] *{pointer-events:none!important}
.cdw-fill{position:absolute;inset:0;width:100%;height:100%;display:block}
.cdw-launch{position:fixed;z-index:60;width:12px;height:12px;margin:-6px 0 0 -6px;border-radius:50%;pointer-events:none;border:2px solid rgba(120,220,255,.9);animation:cdw-launch .85s ease-out forwards}
@keyframes cdw-launch{to{transform:scale(9);opacity:0}}
.cdw-menu{position:absolute;z-index:30;min-width:150px;padding:6px;border-radius:10px;background:rgba(255,255,255,.96);box-shadow:0 10px 30px rgba(0,0,0,.25);color:#20304a}
.cdw-menu button{display:block;width:100%;text-align:left;border:0;background:transparent;color:inherit;font:13px inherit;padding:7px 12px;border-radius:6px}
.cdw-menu button:hover{background:#eef4ff}
.cdw-root[data-variant=hex] .cdw-menu,.cdw-root[data-variant=list] .cdw-menu{background:rgba(2,24,40,.95);border:1px solid var(--cdw-accent);color:#d8f8ff}
/* desktop icons */
.cdw-icons{position:absolute;inset:0}
.cdw-tile{position:absolute;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:6px;padding-top:6px;border-radius:8px;border:1px solid transparent;animation:cdw-in .5s ease-out both;animation-delay:calc(var(--i,0)*35ms)}
@keyframes cdw-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
.cdw-ico{position:relative;width:calc(var(--cdw-icon) * 1.32);height:calc(var(--cdw-icon) * 1.32);display:grid;place-items:center;flex:none}
.cdw-ico img{position:relative;z-index:1;width:var(--cdw-icon);height:var(--cdw-icon);object-fit:contain;pointer-events:none}
.cdw-tile span{max-width:100%;padding:1px 6px;box-sizing:border-box;text-align:center;font-size:12px;line-height:1.3;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow-wrap:anywhere}
.cdw-tile.launch .cdw-ico{animation:cdw-pop .7s cubic-bezier(.3,1.6,.5,1)}
@keyframes cdw-pop{0%{transform:scale(1)}25%{transform:scale(.82)}60%{transform:scale(1.18)}100%{transform:scale(1)}}
.cdw-root[data-variant=glass] .cdw-tile span{color:#fff;background:rgba(20,30,60,.32);border-radius:9px;text-shadow:0 1px 2px rgba(0,0,0,.45)}
.cdw-root[data-variant=glass] .cdw-ico{border-radius:28%;background:linear-gradient(160deg,rgba(255,255,255,.78),rgba(255,255,255,.42));border:1px solid rgba(255,255,255,.85);box-shadow:0 6px 16px rgba(20,40,80,.22),inset 0 1px 0 rgba(255,255,255,.9);backdrop-filter:blur(8px);transition:transform .35s cubic-bezier(.34,1.56,.64,1),box-shadow .3s}
.cdw-root[data-variant=glass] .cdw-tile:hover .cdw-ico{transform:translateY(-5px) scale(1.07);box-shadow:0 12px 22px rgba(20,40,80,.28),inset 0 1px 0 #fff}
.cdw-root[data-variant=glass] .cdw-tile.selected .cdw-ico{border-color:#fff;box-shadow:0 0 0 3px var(--cdw-accent),0 10px 20px rgba(20,40,80,.28)}
.cdw-root[data-variant=glass] .cdw-tile.selected span{background:var(--cdw-accent);color:#2a1a00;text-shadow:none}
.cdw-root[data-variant=hex] .cdw-tile{color:#d9f6ff;text-shadow:0 0 6px rgba(0,200,255,.55)}
.cdw-root[data-variant=hex] .cdw-ico::before{content:"";position:absolute;inset:0;clip-path:polygon(25% 3%,75% 3%,99% 50%,75% 97%,25% 97%,1% 50%);background:linear-gradient(160deg,var(--cdw-accent),rgba(0,120,200,.35) 45%,var(--cdw-accent));opacity:.85;transition:filter .2s}
.cdw-root[data-variant=hex] .cdw-ico::after{content:"";position:absolute;inset:2px;clip-path:polygon(25% 3%,75% 3%,99% 50%,75% 97%,25% 97%,1% 50%);background:radial-gradient(circle at 50% 35%,rgba(40,140,200,.55),rgba(2,22,40,.92) 70%)}
.cdw-root[data-variant=hex] .cdw-ico img{width:calc(var(--cdw-icon) * .8);height:calc(var(--cdw-icon) * .8);filter:drop-shadow(0 0 6px rgba(80,220,255,.65))}
.cdw-root[data-variant=hex] .cdw-tile:hover .cdw-ico::before{filter:brightness(1.5) drop-shadow(0 0 8px var(--cdw-accent))}
.cdw-root[data-variant=hex] .cdw-tile:hover .cdw-ico{animation:cdw-float 1.6s ease-in-out infinite}
@keyframes cdw-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}
.cdw-root[data-variant=hex] .cdw-tile.selected{border-color:rgba(120,240,255,.6);background:linear-gradient(180deg,rgba(0,190,255,.16),rgba(0,190,255,.04));box-shadow:0 0 18px rgba(0,200,255,.35) inset}
.cdw-root[data-variant=list] .cdw-tile{flex-direction:row;align-items:center;gap:10px;padding:0 8px;border-radius:0;color:var(--cdw-accent);font-family:Consolas,"Cascadia Mono",monospace;text-shadow:0 0 5px rgba(61,255,142,.55)}
.cdw-root[data-variant=list] .cdw-ico{width:calc(var(--cdw-icon) * .5);height:calc(var(--cdw-icon) * .5)}
.cdw-root[data-variant=list] .cdw-ico img{width:100%;height:100%;filter:saturate(.3) brightness(1.2)}
.cdw-root[data-variant=list] .cdw-tile span{text-align:left;-webkit-line-clamp:1;font-size:13px;padding:0}
.cdw-root[data-variant=list] .cdw-tile:hover{background:rgba(61,255,142,.08)}
.cdw-root[data-variant=list] .cdw-tile.selected{background:var(--cdw-accent);color:#031a0b;text-shadow:none}
.cdw-root[data-variant=plain] .cdw-tile{color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.7)}
.cdw-root[data-variant=plain] .cdw-tile:hover{background:rgba(255,255,255,.14)}
.cdw-root[data-variant=plain] .cdw-tile.selected{background:rgba(255,255,255,.26);border-color:rgba(255,255,255,.6)}
/* monitor: ring */
.cdw-ring-center{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);text-align:center;color:#e6fbff;text-shadow:0 0 12px var(--cdw-accent);pointer-events:none}
.cdw-ring-clock{font:200 clamp(28px,5.4vmin,64px) "Segoe UI Light","Segoe UI",sans-serif;letter-spacing:.06em}
.cdw-ring-date{font:12px "Segoe UI",sans-serif;letter-spacing:.4em;color:var(--cdw-accent);margin-top:2px}
.cdw-ring-host{font:600 12px Consolas,monospace;letter-spacing:.25em;color:#9feeff;margin-top:10px}
.cdw-gauge{position:absolute;transform:translate(-50%,-50%);text-align:center;color:#bff3ff;pointer-events:none}
.cdw-gauge b{display:block;font:300 26px "Segoe UI Light","Segoe UI",sans-serif;color:#f0fdff;text-shadow:0 0 10px var(--cdw-accent)}
.cdw-gauge small{font:600 10px "Segoe UI",sans-serif;letter-spacing:.3em;color:var(--cdw-accent)}
/* monitor: cards */
.cdw-cards{position:absolute;inset:0;display:flex;flex-direction:column;gap:14px;overflow:hidden}
.cdw-card{position:relative;padding:12px 14px 12px 16px;box-sizing:border-box;background:linear-gradient(135deg,rgba(0,60,100,.32),rgba(0,20,40,.22));border:1px solid rgba(80,210,255,.22);border-left:2px solid var(--cdw-accent);backdrop-filter:blur(2px);color:#cdf3ff;font-size:12px}
.cdw-card::after{content:"";position:absolute;right:-1px;top:-1px;width:16px;height:16px;border-top:2px solid var(--cdw-accent);border-right:2px solid var(--cdw-accent)}
.cdw-card h3{margin:0 0 8px;font:600 11px "Segoe UI",sans-serif;letter-spacing:.32em;color:var(--cdw-accent)}
.cdw-row{display:flex;justify-content:space-between;gap:12px;margin:5px 0}
.cdw-row span{white-space:nowrap;flex:none}
.cdw-row b{text-align:right;overflow-wrap:anywhere;font:600 12px Consolas,"Cascadia Mono",monospace;color:#e8fbff}
.cdw-bar{height:4px;background:rgba(80,200,255,.15);margin:3px 0 7px;position:relative}
.cdw-bar i{position:absolute;left:0;top:0;bottom:0;background:linear-gradient(90deg,#00b4ff,var(--cdw-accent));box-shadow:0 0 6px var(--cdw-accent)}
.cdw-bar.warn i{background:linear-gradient(90deg,#ff9d00,#ffd36b);box-shadow:0 0 6px #ffb347}
.cdw-cores{display:grid;gap:3px;align-items:end;height:46px}
.cdw-cores i{display:block;background:linear-gradient(0deg,#0090d8,var(--cdw-accent));min-height:2px}
/* monitor: terminal */
.cdw-term{position:absolute;inset:0;margin:0;white-space:pre;overflow:hidden;font:13px/1.55 Consolas,"Cascadia Mono","Lucida Console",monospace;color:var(--cdw-accent);text-shadow:0 0 6px rgba(61,255,142,.6)}
.cdw-term .dim{color:#1f8a4c;text-shadow:none}.cdw-term .warn{color:#ffb000}.cdw-term .hi{color:#c9ffe0}
.cdw-cursor{display:inline-block;width:.6em;background:var(--cdw-accent);animation:cdw-blink 1s steps(1) infinite}
@keyframes cdw-blink{50%{opacity:0}}
/* monitor: mini */
.cdw-mini{position:absolute;inset:0;box-sizing:border-box;padding:16px 18px;border-radius:22px;background:linear-gradient(160deg,rgba(255,255,255,.82),rgba(255,255,255,.55));border:1px solid rgba(255,255,255,.9);box-shadow:0 10px 28px rgba(20,30,70,.18);backdrop-filter:blur(10px);color:#1d2a44;overflow:hidden}
.cdw-mini-title{font-size:12px;letter-spacing:.2em;color:#5a6a8a;margin-bottom:4px}
.cdw-mini-clock{font:300 44px "Segoe UI Light","Segoe UI",sans-serif;letter-spacing:1px;line-height:1}
.cdw-mini-date{margin:6px 0 12px;font-size:13px;color:#4a5878}
.cdw-mini-bar{position:relative;display:flex;justify-content:space-between;font-size:12px;margin:7px 0 2px;padding-bottom:7px;color:#33415e}
.cdw-mini-bar::after{content:"";position:absolute;left:0;right:0;bottom:0;height:5px;border-radius:3px;background:rgba(30,50,90,.1)}
.cdw-mini-bar i{position:absolute;left:0;bottom:0;height:5px;border-radius:3px;background:linear-gradient(90deg,#7cc4ff,var(--cdw-accent));z-index:1;transition:width .6s}
.cdw-mini-bar.warn i{background:linear-gradient(90deg,#ffb36b,#ff6a5a)}
.cdw-graph-label{position:absolute;left:8px;top:-18px;font:600 10px "Segoe UI",sans-serif;color:var(--cdw-accent)}
/* companion */
.cdw-root[data-kind=companion]{pointer-events:none}
.cdw-root .pal{position:absolute;left:0;top:0;cursor:grab;z-index:4;will-change:transform;pointer-events:auto}
.cdw-root .pal.held{cursor:grabbing;filter:drop-shadow(0 14px 10px rgba(0,0,0,.25))}
.cdw-root .pal svg{overflow:visible;display:block}
.cdw-root .pal-glow{animation:cdw-glow 2.4s ease-in-out infinite}
@keyframes cdw-glow{0%,100%{opacity:.55}50%{opacity:1}}
.cdw-root .pal-fx{position:absolute;inset:0;pointer-events:none;z-index:5;overflow:visible}
.cdw-root .pal-p{position:absolute;font-style:normal;font-size:20px;animation:cdw-p 1.4s ease-out forwards;text-shadow:0 2px 6px rgba(0,0,0,.2)}
.cdw-root .pal-heart{color:#ff5c8a}.cdw-root .pal-spark{color:#ffd34d}.cdw-root .pal-star{color:#fff3a0}.cdw-root .pal-note{color:#7aa8ff}
@keyframes cdw-p{0%{opacity:0;transform:translate(-50%,-50%) scale(.3)}15%{opacity:1}100%{opacity:0;transform:translate(calc(-50% + var(--dx)),calc(-50% + var(--dy))) rotate(var(--r)) scale(1.1)}}
.cdw-root .pal-ripple{position:absolute;width:10px;height:10px;margin:-5px 0 0 -5px;border-radius:50%;border:2px solid rgba(255,255,255,.85);animation:cdw-ripple .65s ease-out forwards}
@keyframes cdw-ripple{to{transform:scale(7);opacity:0}}
.cdw-root .pal-bubble{position:absolute;z-index:6;max-width:300px;min-height:20px;padding:11px 16px;border-radius:18px;background:linear-gradient(180deg,#fff,#f6f8ff);color:#2b2340;font-size:14px;line-height:1.55;box-shadow:0 8px 22px rgba(20,30,70,.2),0 0 0 2px rgba(255,214,90,.6);pointer-events:none}
.cdw-root .pal-bubble::after{content:"";position:absolute;left:50%;bottom:-10px;margin-left:-10px;border:10px solid transparent;border-top-color:#f6f8ff;border-bottom:0}
/* helmet HUD */
.cdw-visor-top{position:absolute;left:50%;top:4%;transform:translateX(-50%);font:600 12px Consolas,monospace;letter-spacing:.35em;color:var(--cdw-accent);text-shadow:0 0 8px var(--cdw-accent);pointer-events:none;white-space:nowrap}
.cdw-visor-center{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);text-align:center;pointer-events:none;margin-top:clamp(30px,9vmin,90px)}
.cdw-visor-clock{font:200 clamp(22px,4vmin,46px) "Segoe UI Light","Segoe UI",sans-serif;color:#fff;letter-spacing:.08em;text-shadow:0 0 14px var(--cdw-accent)}
.cdw-visor-sub{margin-top:4px;font:600 12px "Segoe UI",sans-serif;letter-spacing:.2em;color:var(--cdw-accent)}
.cdw-visor-status{position:absolute;left:50%;bottom:3%;transform:translateX(-50%);font:600 12px "Segoe UI",sans-serif;letter-spacing:.2em;color:var(--cdw-accent);pointer-events:none;white-space:nowrap}
.cdw-visor-status.warn{color:#ffb000;animation:cdw-blink 1s steps(1) infinite}
.cdw-radar-label{position:absolute;left:50%;bottom:0;transform:translateX(-50%);font:600 12px Consolas,monospace;color:var(--cdw-accent);letter-spacing:.12em;white-space:nowrap;pointer-events:none}
.cdw-root[data-kind=hud_overlay]{pointer-events:none}
.cdw-ov-tl,.cdw-ov-tr,.cdw-ov-bl{position:absolute;font:600 12px Consolas,"Cascadia Mono",monospace;letter-spacing:.16em;color:var(--cdw-accent);text-shadow:0 0 8px var(--cdw-accent);white-space:nowrap}
.cdw-ov-tl{right:5%;top:7.5%}.cdw-ov-tr{right:5%;top:4.5%}.cdw-ov-bl{left:50%;bottom:3.2%;transform:translateX(-50%)}
.cdw-mode{display:flex;gap:6px;padding:5px;border-radius:999px;background:rgba(4,10,20,.6);border:1px solid rgba(255,255,255,.18);backdrop-filter:blur(6px);width:max-content;margin:0 auto}
.cdw-mode-btn{display:flex;flex-direction:column;align-items:center;min-width:92px;padding:6px 18px;border-radius:999px;border:0;background:transparent;color:rgba(255,255,255,.55);font:inherit;cursor:default;transition:background .35s,color .35s,box-shadow .35s}
.cdw-mode-btn b{font:600 15px "Microsoft YaHei UI",sans-serif;letter-spacing:.2em}
.cdw-mode-btn small{font:600 9px Consolas,monospace;letter-spacing:.35em;opacity:.8}
.cdw-mode-btn:first-child.on{background:var(--cdw-work);color:#fff;box-shadow:0 0 18px var(--cdw-work)}
.cdw-mode-btn:last-child.on{background:var(--cdw-play);color:#fff;box-shadow:0 0 18px var(--cdw-play)}
.cdw-mode-btn:not(.on):hover{color:#fff;background:rgba(255,255,255,.08)}
.cdw-mode-note{margin-top:6px;text-align:center;font:11px "Segoe UI",sans-serif;color:rgba(255,255,255,.55);letter-spacing:.08em}
.cdw-mode-wash{position:fixed;inset:0;z-index:70;pointer-events:none;background:radial-gradient(circle at var(--x) var(--y),var(--c) 0,transparent 0);animation:cdw-wash 1.05s ease-out forwards}
@keyframes cdw-wash{0%{opacity:.85;background:radial-gradient(circle at var(--x) var(--y),var(--c) 0%,transparent 8%)}60%{opacity:.45;background:radial-gradient(circle at var(--x) var(--y),transparent 30%,var(--c) 45%,transparent 60%)}100%{opacity:0;background:radial-gradient(circle at var(--x) var(--y),transparent 90%,var(--c) 100%)}}
.cdw-mode-banner{position:fixed;left:50%;top:42%;z-index:71;transform:translate(-50%,-50%);text-align:center;padding:46px 110px;background:radial-gradient(closest-side,rgba(0,0,0,.6),transparent);pointer-events:none;color:#fff;text-shadow:0 0 22px var(--c);animation:cdw-banner 1.8s ease-out forwards}
.cdw-mode-banner b{display:block;font:300 54px "Microsoft YaHei UI","Segoe UI Light",sans-serif;letter-spacing:.4em}
.cdw-mode-banner small{display:block;margin-top:6px;font:600 13px Consolas,monospace;letter-spacing:.6em;color:var(--c)}
@keyframes cdw-banner{0%{opacity:0;transform:translate(-50%,-50%) scale(1.15)}15%{opacity:1;transform:translate(-50%,-50%) scale(1)}75%{opacity:1}100%{opacity:0;transform:translate(-50%,-56%)}}
`;
let injected = false;
export function injectWidgetCSS() {
  if (injected || typeof document === 'undefined') return;
  injected = true;
  const s = document.createElement('style');
  s.dataset.desktopCanvasWidgets = '1';
  s.textContent = widgetCSS;
  document.head.append(s);
}
