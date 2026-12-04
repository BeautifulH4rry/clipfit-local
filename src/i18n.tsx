import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type Lang = 'en' | 'ja';

const en = {
  appName: 'ClipFit Local',
  tagline: 'Fit any video to a file size',
  heroTitle: 'Compress Video to 10MB for Discord',
  heroSub:
    'Shrink game clips and videos to fit Discord’s free 10 MB limit, right in your browser. Nothing is uploaded, so there’s no upload to wait for.',
  trust: ['100% Client-Side', 'Zero Upload', 'Hardware Accelerated', 'Free'],
  dropTitle: 'Drop a video here',
  dropOr: 'or',
  dropChoose: 'Choose a file',
  dropHint: 'MP4 · MOV · WebM · MKV — your file never leaves your device',
  dropActive: 'Drop to open the video',
  analyzing: 'Reading video…',
  notVideo: 'This file can’t be read as a video. Try an MP4, MOV, WebM or MKV file.',
  metaSize: 'Size',
  metaResolution: 'Resolution',
  metaDuration: 'Duration',
  metaFps: 'Frame rate',
  metaAudio: 'Audio',
  yes: 'Yes',
  no: 'No',
  unknown: 'Unknown',
  changeFile: 'Change file',
  alreadyUnder: (mb: number) =>
    `This file is already under ${mb} MB, so you can send it as is. You can still compress it further below.`,
  trimTitle: 'Trim',
  trimHint: 'Drag the handles to keep only the part you need. Shorter clips get better quality.',
  trimStart: 'Start',
  trimEnd: 'End',
  trimLength: 'Length',
  setStart: 'Set start to current time',
  setEnd: 'Set end to current time',
  resetTrim: 'Reset',
  targetTitle: 'Target size',
  presetDiscord: 'Discord (free)',
  presetGmail: 'Gmail attachment',
  presetNitro: 'Discord Nitro Basic',
  presetCustom: 'Custom',
  customLabel: 'Size in MB',
  muteAudio: 'Remove audio',
  muteHint: 'Drops the sound so the whole size budget goes to picture quality.',
  qualityTitle: 'Resolution & frame rate',
  auto: 'Auto (recommended)',
  manual: 'Manual',
  resolution: 'Resolution',
  fps: 'Frame rate',
  original: 'Original',
  planMsg: (res: string, fps: number) => `Output: ${res}, ${fps} fps (lowered to fit the target size)`,
  planKeep: (res: string, fps: number) => `Output: ${res}, ${fps} fps (same as the original)`,
  estVideo: 'Video bitrate',
  estAudio: 'Audio bitrate',
  estLimit: 'Max output size',
  audioOff: 'None',
  lowQuality: 'This clip is long for the target size, so the picture will look rough. Trimming it improves quality a lot.',
  impossible: 'This clip is too long to fit the target size. Trim it or choose a larger size.',
  compress: (mb: number) => `Compress to ${mb} MB`,
  engineWebCodecs: 'WebCodecs GPU Accelerated',
  engineWasm: 'WASM Compatibility Mode',
  engineWasmNote: 'Compatibility mode is slower, and output is limited to 720p.',
  compressing: 'Compressing…',
  loadingEngine: 'Downloading the compatibility engine (about 31 MB, first time only)…',
  passMsg: (n: number) =>
    `Attempt ${n}: the previous result was over the limit, so it’s being compressed a little more.`,
  fallbackMsg: 'Fast GPU mode can’t handle this file, so compatibility mode was used instead.',
  frames: 'Frames',
  processed: 'Processed',
  elapsed: 'Elapsed',
  eta: 'Time left',
  speed: 'Speed',
  realtime: '× realtime',
  pass: 'Attempt',
  cancel: 'Cancel',
  cancelled: 'Compression was cancelled.',
  failed: 'Compression failed',
  retry: 'Back to settings',
  doneTitle: 'Done! Your video is ready',
  before: 'Before',
  after: 'After',
  smaller: 'smaller',
  badgeDiscord: (mb: number) => `Under ${mb}MB — Ready for Discord!`,
  badgeGmail: (mb: number) => `Under ${mb}MB — Ready for Gmail!`,
  badgeCustom: (mb: number) => `Under ${mb}MB — Target reached!`,
  overTarget: (mb: number) =>
    `The result is over ${mb} MB. Trim the clip, remove audio or lower the resolution, then compress again.`,
  download: 'Download MP4',
  another: 'Compress another video',
  adjust: 'Change settings',
  outputInfo: 'Output',
  howTitle: 'How it works',
  howIntro:
    'Most online compressors upload your video to a server, compress it there, and make you download it again. ClipFit Local does all of the work on your own computer or phone instead.',
  how: [
    ['Open your clip', 'Your browser reads the file directly from your device. Nothing is sent over the network.'],
    [
      'Encode on your device',
      'WebCodecs, a feature built into modern browsers, uses your GPU’s hardware video encoder to re-encode the clip, often many times faster than real time.',
    ],
    [
      'Save the MP4',
      'The bitrate is calculated from your target size and the clip length, and the result is checked against the limit before you download it.',
    ],
  ] as Array<[string, string]>,
  howWhyTitle: 'Why there is zero upload time',
  howWhyBody:
    'On a typical 10 Mbps upload connection, a 200 MB clip takes almost three minutes just to reach a server, before compression can even start. ClipFit never uploads anything, so compression starts the moment you click, and your video stays private by design.',
  compareTitle: 'ClipFit Local vs. upload-based compressors',
  compareCols: ['', 'ClipFit Local', 'Typical upload-based sites'] as [string, string, string],
  compareRows: [
    ['Upload time', 'None: processing starts instantly', 'Depends on your connection; minutes for large files'],
    ['Max file size', 'No server cap; limited only by your device’s memory', 'Often capped on free plans'],
    ['Privacy', 'Your video never leaves your device', 'Your video is stored on a third-party server, at least temporarily'],
    ['Cost', 'Free, no watermark, no sign-up', 'Free tiers often add limits, watermarks or sign-up'],
  ] as Array<[string, string, string]>,
  compareNote: 'Based on common free online compressors in general, not any specific service.',
  faqTitle: 'Frequently asked questions',
  faq: [
    [
      'What is Discord’s file size limit?',
      'Free Discord accounts can upload files up to 10 MB, and Nitro Basic raises the limit to 50 MB. Choose the matching preset and ClipFit fits your clip under that limit with a safety margin.',
    ],
    [
      'Which video formats are supported?',
      'You can open MP4, MOV, M4V, WebM and MKV files. Files your browser can’t decode directly are handled automatically by the slower compatibility mode. The output is always an MP4 (H.264 video + AAC audio), which plays on Discord, phones and PCs.',
    ],
    [
      'Is it safe? Is my video uploaded?',
      'Your video is never uploaded. It is read and encoded entirely inside your browser, and nobody, including us, can see it. The only extra download is the compatibility engine, which is fetched from a public CDN the first time it is needed.',
    ],
    [
      'Will the audio go out of sync?',
      'No. Video and audio are cut at the same timestamps and re-encoded from the same timeline, so they stay aligned even after trimming or lowering the frame rate. If the original file is already out of sync, the output will be too.',
    ],
    [
      'Does it work on phones?',
      'Yes. It works in recent versions of Chrome on Android and Safari on iPhone and iPad. Phones are slower than PCs and have less memory, so trim long or 4K clips to the part you need first.',
    ],
    [
      'Why is the output a little under the target size?',
      'ClipFit aims for 95% of the target (about 9.5 MB for 10 MB), so the file is never rejected for being a few bytes over. If a result still comes out too large, it is automatically re-encoded a little smaller.',
    ],
  ] as Array<[string, string]>,
  sisterLabel: 'More local tools:',
  sisterName: 'ClearCut Local (AI Background Remover)',
  footerPrivacy: 'Your videos are processed entirely on your device. Nothing is uploaded or tracked.',
  footerLicense: 'Built with WebCodecs, mp4box.js (BSD-3), mp4-muxer (MIT) and ffmpeg.wasm.',
  privacyLink: 'Privacy Policy',
  termsLink: 'Terms of Use',
  close: 'Close',
  lastUpdated: 'Last updated: December 4, 2026',
  privacyTitle: 'Privacy Policy',
  privacy: [
    [
      'Your videos',
      'Videos you open in ClipFit Local are processed entirely in your browser. They are never uploaded to us or to anyone else, and we cannot see them.',
    ],
    [
      'Information stored on your device',
      'ClipFit Local itself does not set cookies or save personal data on your device. Your language is chosen by the page address (/ for English, /ja/ for Japanese).',
    ],
    ['Analytics', 'We do not run our own analytics or tracking scripts.'],
    [
      'Hosting and server logs',
      'This site is hosted on Cloudflare (Cloudflare Workers). Like any web host, Cloudflare may process technical data such as your IP address and browser type to deliver the site and protect it from abuse.',
    ],
    [
      'Third-party resources',
      'If your browser needs compatibility mode, its engine (ffmpeg.wasm) is downloaded from the jsDelivr CDN. That request is handled by jsDelivr under its own privacy policy.',
    ],
    [
      'Advertising',
      'This site may show ads served by Google AdSense. Google and its partners use cookies to show ads based on your visits to this and other websites. You can turn off personalized ads in Google’s Ads Settings (https://adssettings.google.com). Learn more about how Google uses data at https://policies.google.com/technologies/ads.',
    ],
    ['Changes to this policy', 'We may update this policy. The date at the top shows when it last changed.'],
  ] as Array<[string, string]>,
  termsTitle: 'Terms of Use',
  terms: [
    [
      'Using the service',
      'ClipFit Local is a free tool for compressing videos in your browser. You may use it for personal and commercial purposes.',
    ],
    [
      'Your content',
      'You are responsible for the videos you process. Only use files that you own or have permission to use, and do not use the tool for illegal content.',
    ],
    [
      'No warranty',
      'The service is provided “as is”, without warranties of any kind. We do not guarantee that every file can be processed or that every result will meet a particular size or quality. Always keep a copy of your original files.',
    ],
    [
      'Limitation of liability',
      'To the extent permitted by law, we are not liable for any loss or damage arising from your use of the service, including lost data.',
    ],
    [
      'Open-source software',
      'This site uses open-source software, including mp4box.js (BSD-3-Clause), mp4-muxer (MIT) and ffmpeg.wasm. Each component is provided under its own license.',
    ],
    ['Changes', 'We may change or discontinue the service or these terms at any time.'],
  ] as Array<[string, string]>,
};

export type Dict = typeof en;

const ja: Dict = {
  appName: 'ClipFit Local',
  tagline: '動画を指定サイズに収める',
  heroTitle: 'Discord用に動画を10MBへ圧縮',
  heroSub:
    'ゲームクリップや動画を、Discord無料版の10MB制限に収まるようブラウザだけで圧縮します。アップロードしないので、送信待ちもありません。',
  trust: ['100% ブラウザ内で処理', 'アップロードなし', 'ハードウェア高速化', '無料'],
  dropTitle: 'ここに動画をドロップ',
  dropOr: 'または',
  dropChoose: 'ファイルを選ぶ',
  dropHint: 'MP4 · MOV · WebM · MKV — ファイルが端末の外に送られることはありません',
  dropActive: '指を離すと動画を開きます',
  analyzing: '動画を読み込み中…',
  notVideo: 'この動画は読み込めませんでした。MP4・MOV・WebM・MKV のファイルでお試しください。',
  metaSize: 'サイズ',
  metaResolution: '解像度',
  metaDuration: '長さ',
  metaFps: 'フレームレート',
  metaAudio: '音声',
  yes: 'あり',
  no: 'なし',
  unknown: '不明',
  changeFile: '別のファイルにする',
  alreadyUnder: (mb: number) =>
    `このファイルはすでに${mb}MB未満なので、そのまま送れます。さらに小さくしたい場合は下の設定で圧縮できます。`,
  trimTitle: 'トリミング',
  trimHint: 'つまみをドラッグして残す部分を選びます。短くするほど画質が上がります。',
  trimStart: '開始',
  trimEnd: '終了',
  trimLength: '長さ',
  setStart: '再生位置を開始点に',
  setEnd: '再生位置を終了点に',
  resetTrim: 'リセット',
  targetTitle: '目標サイズ',
  presetDiscord: 'Discord（無料）',
  presetGmail: 'Gmail添付',
  presetNitro: 'Discord Nitro Basic',
  presetCustom: 'カスタム',
  customLabel: 'サイズ（MB）',
  muteAudio: '音声を削除',
  muteHint: '音声をなくし、その分の容量をすべて画質に回します。',
  qualityTitle: '解像度とフレームレート',
  auto: '自動（おすすめ）',
  manual: '手動',
  resolution: '解像度',
  fps: 'フレームレート',
  original: '元のまま',
  planMsg: (res: string, fps: number) => `出力：${res}・${fps}fps（目標サイズに収めるため下げます）`,
  planKeep: (res: string, fps: number) => `出力：${res}・${fps}fps（元の動画と同じ）`,
  estVideo: '映像ビットレート',
  estAudio: '音声ビットレート',
  estLimit: '出力サイズの上限',
  audioOff: 'なし',
  lowQuality: '目標サイズに対して動画が長いため、画質が粗くなります。トリミングすると大きく改善します。',
  impossible: '動画が長すぎて目標サイズに収まりません。トリミングするか、大きいサイズを選んでください。',
  compress: (mb: number) => `${mb}MBに圧縮する`,
  engineWebCodecs: 'WebCodecs GPU Accelerated',
  engineWasm: 'WASM Compatibility Mode',
  engineWasmNote: '互換モードは処理が遅く、出力は最大720pになります。',
  compressing: '圧縮中…',
  loadingEngine: '互換エンジンをダウンロード中（約31MB・初回のみ）…',
  passMsg: (n: number) => `${n}回目：前回の結果が上限を超えたため、もう少し小さく圧縮し直しています。`,
  fallbackMsg: 'このファイルは高速なGPUモードで処理できないため、互換モードに切り替えました。',
  frames: 'フレーム数',
  processed: '処理済み',
  elapsed: '経過時間',
  eta: '残り時間',
  speed: '速度',
  realtime: '倍速',
  pass: '試行回数',
  cancel: 'キャンセル',
  cancelled: '圧縮をキャンセルしました。',
  failed: '圧縮に失敗しました',
  retry: '設定に戻る',
  doneTitle: '完了！動画ができました',
  before: '圧縮前',
  after: '圧縮後',
  smaller: '縮小',
  badgeDiscord: (mb: number) => `${mb}MB未満 — Discordに送れます！`,
  badgeGmail: (mb: number) => `${mb}MB未満 — Gmailに添付できます！`,
  badgeCustom: (mb: number) => `${mb}MB未満 — 目標サイズを達成！`,
  overTarget: (mb: number) =>
    `${mb}MBを超えてしまいました。トリミング・音声の削除・解像度を下げるのいずれかを試して、もう一度圧縮してください。`,
  download: 'MP4をダウンロード',
  another: '別の動画を圧縮',
  adjust: '設定を変えてやり直す',
  outputInfo: '出力',
  howTitle: '仕組み',
  howIntro:
    '一般的なオンライン圧縮サービスは、動画をサーバーにアップロードしてから圧縮し、それを再びダウンロードさせます。ClipFit Local は、その処理をすべてお使いのPCやスマホの中で行います。',
  how: [
    ['動画を開く', 'ブラウザが端末内のファイルを直接読み込みます。ネットワークには何も送信されません。'],
    [
      '端末内でエンコード',
      'モダンブラウザに組み込まれた WebCodecs が、GPUのハードウェアエンコーダーを使って動画を再圧縮します。多くの場合、再生時間の何倍もの速さで処理できます。',
    ],
    [
      'MP4を保存',
      '目標サイズと動画の長さからビットレートを計算し、ダウンロード前に上限を超えていないか確認します。',
    ],
  ],
  howWhyTitle: 'アップロード時間がゼロの理由',
  howWhyBody:
    '一般的な上り10Mbpsの回線だと、200MBの動画をサーバーに送るだけで約3分かかり、その後でようやく圧縮が始まります。ClipFit は何もアップロードしないので、ボタンを押した瞬間に圧縮が始まり、動画が外部に渡ることもありません。',
  compareTitle: 'ClipFit Local とアップロード型圧縮サイトの比較',
  compareCols: ['', 'ClipFit Local', '一般的なアップロード型サイト'],
  compareRows: [
    ['アップロード時間', 'なし（すぐに処理開始）', '回線速度しだい。大きいファイルは数分以上'],
    ['最大ファイルサイズ', 'サーバー側の上限なし（端末のメモリ次第）', '無料プランでは上限があることが多い'],
    ['プライバシー', '動画が端末の外に出ない', '一時的にでも第三者のサーバーに保存される'],
    ['料金', '無料・透かしなし・登録不要', '無料版は制限・透かし・会員登録が必要なことが多い'],
  ],
  compareNote: '一般的な無料オンライン圧縮サービスとの比較であり、特定のサービスを指すものではありません。',
  faqTitle: 'よくある質問',
  faq: [
    [
      'Discordのファイルサイズ上限はいくつですか？',
      '無料アカウントは10MBまで、Nitro Basic は50MBまでアップロードできます。対応するプリセットを選べば、余裕を持って上限内に収めます。',
    ],
    [
      'どの動画形式に対応していますか？',
      'MP4・MOV・M4V・WebM・MKV を開けます。ブラウザが直接デコードできないファイルは、自動で低速な互換モードで処理します。出力は常にMP4（H.264映像＋AAC音声）で、Discord・スマホ・PCでそのまま再生できます。',
    ],
    [
      '安全ですか？動画はアップロードされますか？',
      'アップロードは一切ありません。読み込みからエンコードまですべてブラウザ内で行うため、運営者を含め誰も動画を見ることはできません。追加でダウンロードされるのは、必要になったときに公開CDNから取得する互換エンジンだけです。',
    ],
    [
      '音ズレしませんか？',
      'しません。映像と音声を同じタイムスタンプで切り出し、同じ時間軸のまま再エンコードするため、トリミングやフレームレートを下げた場合でもずれません。ただし、元の動画がすでにずれている場合はそのままになります。',
    ],
    [
      'スマホでも使えますか？',
      '使えます。Android の Chrome、iPhone・iPad の Safari の最新版に対応しています。スマホはPCより遅くメモリも少ないため、長い動画や4K動画は先に必要な部分だけトリミングしてください。',
    ],
    [
      '出力が目標サイズより少し小さいのはなぜですか？',
      '数バイトの超過で送信を拒否されないよう、目標の95%（10MBなら約9.5MB）を狙っているためです。それでも超えた場合は、自動で少し小さく圧縮し直します。',
    ],
  ],
  sisterLabel: 'ほかのローカルツール:',
  sisterName: 'ClearCut Local（AI背景削除）',
  footerPrivacy: '動画はすべてお使いの端末内で処理されます。アップロードや追跡は一切ありません。',
  footerLicense: 'WebCodecs、mp4box.js (BSD-3)、mp4-muxer (MIT)、ffmpeg.wasm を使用しています。',
  privacyLink: 'プライバシーポリシー',
  termsLink: '利用規約',
  close: '閉じる',
  lastUpdated: '最終更新日：2026年12月4日',
  privacyTitle: 'プライバシーポリシー',
  privacy: [
    [
      '動画について',
      'ClipFit Local で開いた動画は、すべてブラウザ内で処理されます。運営者を含め、どこにもアップロードされず、運営者が内容を見ることもできません。',
    ],
    [
      '端末に保存する情報',
      'ClipFit Local 自体は、Cookie の設定や個人データの端末への保存を行いません。表示言語はページのURL（英語は / 、日本語は /ja/ ）で切り替わります。',
    ],
    ['アクセス解析', '当サイト独自のアクセス解析やトラッキングは行っていません。'],
    [
      'ホスティングとサーバーログ',
      '当サイトは Cloudflare（Cloudflare Workers）でホストされています。一般的なWebサーバーと同様に、Cloudflare はサイトの配信と不正アクセス対策のため、IPアドレスやブラウザの種類などの技術情報を処理することがあります。',
    ],
    [
      '外部リソース',
      '互換モードが必要な場合、そのエンジン（ffmpeg.wasm）を jsDelivr CDN からダウンロードします。この通信には jsDelivr のプライバシーポリシーが適用されます。',
    ],
    [
      '広告について',
      '当サイトでは、Google AdSense による広告を表示する場合があります。Google などの第三者配信事業者は Cookie を使用して、当サイトや他サイトへの過去のアクセス情報に基づいた広告を表示します。パーソナライズ広告は Google の広告設定（https://adssettings.google.com）で無効にできます。Google によるデータの利用については https://policies.google.com/technologies/ads をご覧ください。',
    ],
    ['ポリシーの変更', '本ポリシーは変更されることがあります。最終更新日は上部に記載しています。'],
  ],
  termsTitle: '利用規約',
  terms: [
    ['サービスの利用', 'ClipFit Local は、ブラウザ内で動画を圧縮する無料ツールです。個人・商用を問わずご利用いただけます。'],
    [
      'コンテンツの責任',
      '処理する動画の責任は利用者にあります。ご自身が権利を持つ、または使用を許可されたファイルのみを使用し、違法なコンテンツには使用しないでください。',
    ],
    [
      '無保証',
      '本サービスは「現状のまま」提供され、いかなる保証もありません。すべてのファイルを処理できること、特定のサイズや画質になることは保証しません。元のファイルは必ず保管してください。',
    ],
    [
      '責任の制限',
      '法律で認められる範囲で、本サービスの利用によって生じたデータの消失を含むいかなる損害についても、運営者は責任を負いません。',
    ],
    [
      'オープンソースソフトウェア',
      '当サイトは mp4box.js (BSD-3-Clause)、mp4-muxer (MIT)、ffmpeg.wasm などのオープンソースソフトウェアを使用しています。各ソフトウェアはそれぞれのライセンスに従って提供されます。',
    ],
    ['変更', '運営者は、本サービスや本規約をいつでも変更・終了できるものとします。'],
  ],
};

const dicts: Record<Lang, Dict> = { en, ja };

/* ---------------- URL ↔ language ---------------- */
// Each language has its own crawlable URL: English at "/", Japanese at "/ja/".
// The static <head> of each page (index.html, ja/index.html) carries the
// matching title/description; we keep it in sync when switching in-app.

export const SITE_URL = 'https://clipfit-local.veraluxapp.workers.dev';
export const LANG_PATH: Record<Lang, string> = { en: '/', ja: '/ja/' };

export function langFromPath(path: string): Lang {
  return /^\/ja(\/|$)/.test(path) ? 'ja' : 'en';
}

const HEAD: Record<Lang, { title: string; description: string; locale: string }> = {
  en: {
    title: 'ClipFit Local — Compress Video to 10MB for Discord (Zero Upload)',
    description:
      'Compress any video or game clip to under 10MB for Discord, free and right in your browser. No upload, no waiting, no watermark. Trim, pick 10 / 25 / 50MB or a custom size, and download an MP4 in seconds.',
    locale: 'en_US',
  },
  ja: {
    title: 'ClipFit Local — 動画をDiscord用に10MBへ圧縮（アップロード不要・無料）',
    description:
      '動画やゲームクリップを、Discordの10MB制限に収まるようブラウザだけで無料圧縮。アップロード不要で待ち時間ゼロ、透かしなし。トリミングして10MB・25MB・50MB・任意のサイズを選び、MP4ですぐ保存できます。',
    locale: 'ja_JP',
  },
};

function setMeta(selector: string, attr: string, value: string) {
  document.querySelector(selector)?.setAttribute(attr, value);
}

function applyHead(lang: Lang) {
  const h = HEAD[lang];
  const url = SITE_URL + LANG_PATH[lang];
  document.documentElement.lang = lang;
  document.title = h.title;
  setMeta('meta[name="description"]', 'content', h.description);
  setMeta('link[rel="canonical"]', 'href', url);
  setMeta('meta[property="og:url"]', 'content', url);
  setMeta('meta[property="og:title"]', 'content', h.title);
  setMeta('meta[property="og:description"]', 'content', h.description);
  setMeta('meta[property="og:locale"]', 'content', h.locale);
  setMeta('meta[name="twitter:title"]', 'content', h.title);
  setMeta('meta[name="twitter:description"]', 'content', h.description);
}

interface I18nCtx {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: Dict;
}

const Ctx = createContext<I18nCtx | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => langFromPath(location.pathname));

  // Switch language by moving to that language's URL without reloading,
  // so a loaded video and its settings survive the switch.
  const setLang = useCallback((l: Lang) => {
    if (langFromPath(location.pathname) !== l) {
      history.pushState(null, '', LANG_PATH[l] + location.search + location.hash);
    }
    setLangState(l);
  }, []);

  // Browser back/forward between / and /ja/.
  useEffect(() => {
    const onPop = () => setLangState(langFromPath(location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => applyHead(lang), [lang]);

  const value = useMemo(() => ({ lang, setLang, t: dicts[lang] }), [lang, setLang]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18nCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useI18n must be used inside I18nProvider');
  return c;
}
