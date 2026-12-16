# ShangHover Privacy Policy

Last updated: December 17, 2026

ShangHover is a Chinese hover dictionary for Chrome and Firefox. This policy explains
what data the extension handles and where it goes.

## Summary

- The developer collects no data. There are no analytics, no tracking, and no ShangHover
  servers.
- Dictionary lookups happen on your device, using a dictionary bundled with the extension.
- Text leaves your device only when you use an optional feature (pronunciation audio or
  AI explanations), and it goes straight to the provider you set up.

## Web page content

The extension runs on the web pages you visit so it can show a popup when you hover over
Chinese text. It reads only the text under the mouse pointer and looks it up locally.
Page content is not stored, logged, or sent anywhere unless you use one of the optional
features below.

## Optional features that send data to third parties

These features are off until you set them up with your own account and API key. Data
goes straight from your browser to the provider. It does not pass through any server run
by the developer.

- **Pronunciation audio (Soniox).** When you click a speaker button, the Chinese word or
  text being read aloud is sent to Soniox to generate the audio.
- **AI explanations (a provider you choose).** When you click a prompt, the hovered word,
  the sentence around it (up to 400 characters), the prompt text, and any follow-up
  question you type are sent to the AI provider you configured, such as OpenAI,
  OpenRouter, or a model running on your own computer.
- **Settings checks.** When you check a key or load the list of voices or models on the
  Options page, your API key is sent to that provider to authorize the request.

How these providers handle your data is governed by their own privacy policies.

The extension asks for access to a provider's site only when you set that provider up,
and uses that access only to call the provider's API.

## Data stored on your device

- **Settings** (appearance, behaviour, prompts, chosen providers, and the sites where you
  turned hover lookups off) are saved in the browser's extension storage. If you have
  browser sync turned on, your browser syncs them across your devices through your
  browser account. The developer has no access to them.
- **API keys** are encrypted and stored in the extension's private storage, which web
  pages can't reach. They are never synced and are not shown again after you save them.
- **Caches.** Generated audio (up to 50 MB) and AI answers (up to 5 MB) are cached on
  your device so repeated requests are instant and aren't billed twice. Older entries
  are removed automatically.

Removing the extension deletes this data from that device.

## Data sharing and sale

The developer does not collect, sell, or share any user data, and does not use it for
advertising, creditworthiness, or any purpose unrelated to the extension's features.

## Changes

If this policy changes, the updated version will be published here with a new date.

## Contact

Questions or concerns: open an issue at https://github.com/ChrisVilches/ShangHover/issues
