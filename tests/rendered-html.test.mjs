import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";

const repositoryStatus = JSON.parse(await readFile(new URL("../app/repository-status.json", import.meta.url), "utf8"));
const scriptureVerses = JSON.parse(await readFile(new URL("../app/scripture-verses.json", import.meta.url), "utf8"));
const globalStyles = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
const tanyaStyles = await readFile(new URL("../app/projects/tanyaos/tanyaos.css", import.meta.url), "utf8");
const homepageSource = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
const studioToolLogosSource = await readFile(new URL("../app/StudioToolLogos.tsx", import.meta.url), "utf8");
const shareButtonSource = await readFile(new URL("../app/ShareButton.tsx", import.meta.url), "utf8");
const siteHeaderSource = await readFile(new URL("../app/SiteHeader.tsx", import.meta.url), "utf8");
const aboutPageSource = await readFile(new URL("../app/about/page.tsx", import.meta.url), "utf8");
const everyExpertEmbedSource = await readFile(new URL("../app/about/EveryExpertEmbed.tsx", import.meta.url), "utf8");
const expectedPrivateProjects = Object.values(repositoryStatus.repositories).filter((repository) => repository.visibility === "PRIVATE").length;

// The bundled Worker uses Cloudflare runtime modules that plain Node cannot import.
const previewOrigin = "http://127.0.0.1:4183";
const preview = spawn(process.execPath, [
  fileURLToPath(new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url)),
  "dev", "--config", "dist/server/wrangler.json", "--ip", "127.0.0.1", "--inspector-port", "0", "--port", "4183",
], {
  cwd: new URL("../", import.meta.url),
  env: { ...process.env, WRANGLER_SEND_METRICS: "false", WRANGLER_LOG_PATH: ".wrangler/wrangler.log" },
  stdio: ["ignore", "pipe", "pipe"],
});
let previewLogs = "";
let previewError;
for (const stream of [preview.stdout, preview.stderr]) {
  stream.setEncoding("utf8");
  stream.on("data", (chunk) => { previewLogs = (previewLogs + chunk).slice(-12_000); });
}
preview.on("error", (error) => { previewError = error; });
after(() => preview.kill());

let ready = false;
for (let attempt = 0; attempt < 60; attempt += 1) {
  if (previewError || preview.exitCode !== null || preview.signalCode !== null) break;
  try {
    const response = await fetch(previewOrigin, { signal: AbortSignal.timeout(1_000) });
    if (response.ok) {
      await response.body?.cancel();
      ready = true;
      break;
    }
  } catch {
    // The local Worker may need a few seconds to start.
  }
  await new Promise((resolve) => setTimeout(resolve, 500));
}
if (!ready) {
  preview.kill();
  throw new Error(`Rendered HTML Worker preview did not start. ${previewError?.message ?? ""}\n${previewLogs}`);
}

async function render(path = "/") {
  return fetch(`${previewOrigin}${path}`, { headers: { accept: "text/html" }, redirect: "manual" });
}

test("includes locally hosted Grok and Unity logos in their appropriate studio categories", async () => {
  const grokCategory = studioToolLogosSource.split('label: "AI & Assistants"')[1].split('label: "Development & Frameworks"')[0];
  const gameCategory = studioToolLogosSource.split('label: "3D, Animation & Games"')[1].split('label: "Photo & Digital Painting"')[0];
  assert.match(grokCategory, /name: "Grok", icon: "grok"/);
  assert.match(gameCategory, /name: "Unity", icon: "unity"/);
  const grokSvg = await readFile(new URL("../public/tech-icons/grok.svg", import.meta.url), "utf8");
  const unitySvg = await readFile(new URL("../public/tech-icons/unity.svg", import.meta.url), "utf8");
  assert.match(grokSvg, /<title>Grok \(xAI\)<\/title>/);
  assert.match(unitySvg, /<title>Unity<\/title>/);
});

test("preserves the complete supplied Scripture ticker collection", () => {
  assert.equal(scriptureVerses.length, 100);
  assert.equal(scriptureVerses.filter((verse) => verse.wordsOfChrist).length, 37);
  assert.deepEqual(scriptureVerses[0], {
    reference: "Psalm 46:1",
    text: "God is our refuge and strength, a very present help in trouble.",
    wordsOfChrist: false,
  });
});

test("keeps the mobile navigation available while scrolling sections", () => {
  assert.match(globalStyles, /@media\(max-width:760px\)\{\.site-header\{[^}]*position:fixed/);
  assert.match(globalStyles, /\.work,\.studio,\.support\{scroll-margin-top:70px\}/);
});

test("locks the mobile page and header to the viewport", () => {
  assert.match(globalStyles, /html,body\{[^}]*max-width:100%;overflow-x:hidden;overscroll-behavior-x:none\}/);
  assert.match(globalStyles, /@media\(max-width:760px\)\{\.site-header\{position:fixed;top:0;right:0;bottom:auto;left:0;width:100%;max-width:100%;transform:none\}/);
});

test("keeps the homepage hero statement proportionate across screen sizes", () => {
  assert.match(globalStyles, /\.hero h1\{font-size:clamp\(62px,7\.5vw,116px\);line-height:\.86\}/);
  assert.match(globalStyles, /@media\(max-width:760px\)\{\.hero h1\{font-size:clamp\(52px,15\.5vw,82px\)\}\}/);
});

function assertSharedMobileNavigation(html) {
  assert.match(html, /aria-label="Open navigation menu"/);
  assert.match(html, /aria-controls="mobile-navigation"/);
  assert.match(html, /id="mobile-navigation" class="mobile-nav-panel"/);
  assert.match(html, /aria-label="Mobile navigation"/);
  assert.match(html, /aria-label="Share this page"/);
  assert.match(html, /class="site-share mobile-share"/);
  assert.match(html, /class="site-share desktop-share"/);
  assert.match(shareButtonSource, /data-share-target="instagram"/);
  assert.match(shareButtonSource, /Copy project banner and link, then open Instagram/);
  assert.ok(shareButtonSource.includes("https://www.instagram.com/"));
  assert.match(shareButtonSource, /shareImage\?: string/);
  assert.match(shareButtonSource, /navigator\.canShare/);
  assert.ok(shareButtonSource.includes("https://wa.me/?text="));
  assert.match(shareButtonSource, /Project banner:/);
  assert.match(homepageSource, /shareImage=\{project\.image\}/);
  if (!html.includes('property="og:image" content="http://localhost:3000/optimized/og.jpg"') && !html.includes('property="og:image" content="https://majesticcreations.org/optimized/og.jpg"')) assertProjectShareMetadata(html);
  assert.match(html, /class="theme-toggle"/);
  assert.match(html, /aria-label="Switch to light mode"/);
  assert.match(html, /class="accessibility-menu"/);
  assert.match(html, /aria-label="Accessibility settings"/);
  const accessibility = html.indexOf('class="accessibility-menu"');
  const theme = html.indexOf('class="theme-toggle"');
  const share = html.indexOf('class="site-share desktop-share"');
  assert.ok(accessibility < theme && theme < share, "accessibility and theme controls should sit to the left of Share");
  const primaryNav = html.match(/<nav aria-label="Primary navigation">(.*?)<\/nav>/)?.[1] ?? "";
  assert.match(primaryNav, /aria-expanded="false" aria-controls="projects-submenu">Projects<\/a>/);
  assert.match(primaryNav, /id="projects-submenu" hidden=""><a href="\/projects\/jasperprism\/?">Jasper Prism<\/a><a href="\/projects\/tanyaos\/?">Research Project: Tanya OS<\/a>/);
  assert.match(primaryNav, /id="blog-submenu" hidden=""><a href="\/community"[^>]*>Community<\/a><\/div><\/div>/);
  assert.match(primaryNav, /id="studio-submenu" hidden=""><a href="\/about"[^>]*>About Me<\/a><\/div><\/div>/);
  assert.match(primaryNav, /id="contact-submenu" hidden=""><a href="(?:\/#support|#support)"[^>]*>Support<\/a><\/div><\/div>/);
  const mobileNav = html.match(/<nav id="mobile-navigation".*?>(.*?)<\/nav>/)?.[1] ?? "";
  assert.match(mobileNav, /<a(?=[^>]*class="mobile-unreal-engine-link")(?=[^>]*href="\/projects\/jasperprism\/?")[^>]*>Jasper Prism<\/a>/);
  assert.match(mobileNav, /<a(?=[^>]*class="mobile-research-link")(?=[^>]*href="\/projects\/tanyaos\/?")[^>]*>Research Project: Tanya OS<\/a>/);
  assert.match(mobileNav, /aria-label="Expand Blog links" aria-expanded="false" aria-controls="mobile-blog-submenu"/);
  assert.match(mobileNav, /id="mobile-blog-submenu" hidden=""><a class="mobile-nav-sub-link" href="\/community"[^>]*>Community<\/a><\/div>/);
  assert.match(mobileNav, /id="mobile-studio-submenu" hidden=""><a class="mobile-nav-sub-link" href="\/about"[^>]*>About Me<\/a><\/div>/);
  assert.match(mobileNav, /id="mobile-contact-submenu" hidden=""><a class="mobile-nav-sub-link" href="(?:\/#support|#support)"[^>]*>Support<\/a><\/div>/);
  assert.match(siteHeaderSource, /event\.key !== "Escape"/);
  assert.match(siteHeaderSource, /mobileMenuButtonRef\.current\?\.focus\(\)/);
  assert.match(globalStyles, /\.nav-dropdown a:focus-visible/);
  assert.match(globalStyles, /\.site-header #contact-submenu\{left:50%;transform:translateX\(-50%\)\}/);
  assert.match(globalStyles, /\.site-header \.nav-dropdown-panel>a\{[^}]*background:transparent;border:0;box-shadow:none/);
  assert.match(globalStyles, /\.site-header:has\(\.nav-dropdown:hover\) \+ \.hero \.scripture-ticker,\s*\.site-header:has\(\.nav-dropdown:focus-within\) \+ \.hero \.scripture-ticker\{filter:blur\(2\.5px\);opacity:\.48\}/);
  assert.match(homepageSource, /filter === "unreal-engine"/);
  assert.match(homepageSource, /activeCategory === "Creative and Development" \?/);
  assert.doesNotMatch(siteHeaderSource, /<Link[^>]*Research Project: Tanya OS/);
  const topLevelOrder = ["Projects", "Blog", "Studio", "Contact Us"].map((label) => primaryNav.indexOf(`>${label}</a>`));
  assert.ok(topLevelOrder.every((index, position) => index >= 0 && (position === 0 || topLevelOrder[position - 1] < index)), "top-level navigation should remain Projects, Blog, Studio, Contact Us");
  assert.doesNotMatch(primaryNav, />Releases<\/a>/);
}

function assertProjectShareMetadata(html) {
  assert.doesNotMatch(html, /property="og:image:url"/i);
  assert.doesNotMatch(html, /property="og:image:secure_url"/i);
  assert.doesNotMatch(html, /name="twitter:image:alt" content="Majestic Creations — Apps, Games, Worlds &amp; Ideas"/i);
}

test("renders the independent JasperPrism Unreal Engine experience", async () => {
  const response = await render("/projects/jasperprism");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<title>JasperPrism/);
  assert.match(html, /rel="canonical"[^>]+projects\/jasperprism\//);
  assert.match(html, /class="prism-page"/);
  assert.match(html, /id="prism-title"/);
  assert.match(html, /realizing light/);
  assert.match(html, /aria-label="JasperPrism navigation"/);
  for (const anchor of ["vision", "light-study", "development"]) {
    assert.ok(html.includes('href="#' + anchor + '"'));
    assert.ok(html.includes('id="' + anchor + '"'));
  }
  assert.match(html, /jasperprism\/banner-1086.webp/);
  assert.match(html, /jasperprism\/crystal-cutout-640.webp/);
  assert.match(html, /class="prism-cinema prism-light-stage" data-rendering="artwork"/);
  assert.match(html, /Revelation 21:11 \(AMP\)/);
  assert.match(html, /<video[^>]+id="prism-banner-film"[^>]+playsInline=""[^>]+preload="none"/i);
  assert.match(html, /<source[^>]+src="\/projects\/jasperprism\/prism-banner-cinematic\.mp4"/);
  assert.match(html, /<video[^>]+src="\/projects\/jasperprism\/prism-reveal\.mp4"[^>]+playsInline=""[^>]+preload="none"/i);
  assert.match(html, /id="prism-contrast" type="range"/);
  assert.match(html, /id="prism-saturation" type="range"/);
  assert.match(html, /aria-pressed="false"/);
  assert.match(html, /not a demonstration of the Unreal Engine plugin/);
  assert.match(html, /A public release is not yet available/);
  assert.doesNotMatch(html, /Coming Soon Page being built/);
  assert.doesNotMatch(html, /class="site-header/);
  assertProjectShareMetadata(html);
});

test("forwards the legacy Unreal Engine address to Jasper Prism", async () => {
  const response = await render("/projects/unreal-engine");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /http-equiv="refresh" content="0;url=\/projects\/jasperprism\/"/i);
  assert.match(html, /rel="canonical"[^>]+projects\/jasperprism\//);
  assert.match(html, /class="prism-page"/);
});

test("server-renders the Majestic Creations portfolio", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assertSharedMobileNavigation(html);
  assert.match(html, /<title>Majestic Creations \| Apps, Games, Worlds &amp; Ideas<\/title>/i);
  assert.match(html, /<html lang="en" data-theme="dark"/i);
  assert.match(html, /property="og:type" content="website"/i);
  assert.match(html, /property="og:site_name" content="Majestic Creations"/i);
  assert.match(html, /property="og:image" content="http:\/\/localhost:3000\/optimized\/og\.jpg"/i);
  assert.match(html, /property="og:image:width" content="1672"/i);
  assert.match(html, /property="og:image:height" content="941"/i);
  assert.match(html, /name="twitter:card" content="summary_large_image"/i);
  assert.match(html, /name="twitter:image" content="http:\/\/localhost:3000\/optimized\/og\.jpg"/i);
  assert.match(html, /rel="canonical" href="http:\/\/localhost:3000"/i);
  assert.match(html, /type="application\/ld\+json"/i);
  assert.match(html, /"@type":"Organization"/i);
  assert.match(html, /"@type":"WebSite"/i);
  assert.match(html, /rel="shortcut icon" href="\/favicon-32x32\.png"/i);
  assert.match(html, /<link\b(?=[^>]*\brel="icon")(?=[^>]*\bhref="\/favicon-32x32\.png")(?=[^>]*\bsizes="32x32")(?=[^>]*\btype="image\/png")[^>]*>/i);
  assert.match(html, /<link\b(?=[^>]*\brel="icon")(?=[^>]*\bhref="\/icon-192x192\.png")(?=[^>]*\bsizes="192x192")(?=[^>]*\btype="image\/png")[^>]*>/i);
  assert.match(html, /<link\b(?=[^>]*\brel="apple-touch-icon")(?=[^>]*\bhref="\/apple-touch-icon\.png")(?=[^>]*\bsizes="180x180")(?=[^>]*\btype="image\/png")[^>]*>/i);
  assert.doesNotMatch(html, /rel="(?:shortcut icon|icon|apple-touch-icon)" href="\/brand\/majestic-lion\.png"/i);
  assert.match(html, /<link rel="alternate" type="application\/rss\+xml" title="Majestic Creations Journal" href="\/rss\.xml"/i);
  assert.match(html, /Turning bold ideas/);
  assert.match(html, /aria-label="Bible verses of encouragement"/);
  assert.match(html, /God is our refuge and strength/);
  assert.match(html, /Psalm 46:1(?:<!-- -->)? · KJV/);
  assert.doesNotMatch(html, /aria-label="Previous Bible verse"/);
  assert.doesNotMatch(html, /aria-label="Next Bible verse"/);
  assert.match(html, /Portfolios &amp; Socials/);
  assert.doesNotMatch(html, /Connect \/ View Portfolios/);
  assert.match(html, /aria-label="Open navigation menu"/);
  assert.match(html, /aria-controls="mobile-navigation"/);
  assert.match(html, /id="mobile-navigation" class="mobile-nav-panel"/);
  assert.match(html, /aria-label="Mobile navigation"/);
  assert.match(html, /href="https:\/\/ko-fi\.com\/cmdrstriker"/);
  assert.match(html, /Ko-fi Donate/);
  assert.match(html, /href="https:\/\/paypal\.me\/mcographics\?locale\.x=en_US&amp;country\.x=CA"/);
  assert.match(html, /PayPal Donate/);
  assert.doesNotMatch(html, /Direct donation options will be added here soon/);
  assert.match(html, /into digital reality\./);
  assert.doesNotMatch(html, /Building useful/);
  assert.match(html, /All<br\/><em>projects\.<\/em>/);
  assert.match(html, /Work Day with God/);
  assert.match(html, /href="\/projects\/work-day-with-god"/);
  const workDayCardStart = html.indexOf('data-project-title="Work Day with God"');
  const workDayCardEnd = html.indexOf("</article>", workDayCardStart);
  assert.match(html.slice(workDayCardStart, workDayCardEnd), /src="\/projects\/work-day-with-god-card-banner\.png"/);
  assert.match(html, /href="\/projects\/bible-recorder-note-taker"/);
  assert.match(html, /href="\/projects\/from-darkness-to-light"/);
  assert.match(html, /src="\/projects\/from-islam-to-christ-banner\.png"/);
  assert.match(html, /src="\/projects\/fromislamtochrist\.png"/);
  assert.match(html, /latest public build is From Islam to Christ v0\.2\.28 for Windows and Android/);
  assert.match(html, /data-project-title="From Islam to Christ"/);
  assert.match(html, /Choose Version/);
  assert.match(homepageSource, /releases\/download\/v0\.2\.28\/From-Islam-to-Christ-0\.2\.28-x64\.exe/);
  assert.match(homepageSource, /releases\/download\/v0\.2\.28\/From-Islam-to-Christ-0\.2\.28\.apk/);
  assert.match(homepageSource, /repository: "FromIslamtoChrist"/);
  assert.match(html, /Explore the full project/);
  assert.match(html, /class="hero-feature"/);
  assert.match(html, /aria-label="Featured releases carousel"/);
  assert.match(html, /class="featured-release-card featured-release-card-0 is-active"/);
  assert.match(html, /class="featured-release-card featured-release-card-1 is-next"/);
  assert.match(html, /class="featured-release-card featured-release-card-6 is-previous"/);
  assert.match(html, /href="\/projects\/words-of-yeshua"/);
  assert.match(html, /href="\/projects\/public-nuisance"/);
  assert.match(html, /aria-label="Featured application control"/);
  assert.match(html, /aria-label="Select previous featured application"/);
  assert.match(html, /aria-label="Select next featured application"/);
  assert.match(html, /aria-label="Choose a featured application"/);
  assert.match(html, /App Control/);
  const featuredOrder = ["Work Day with God", "Words of Yeshua", "Public Nuisance", "ChainBreaker", "Bible Recorder & Note Taker"].map((title) => homepageSource.indexOf(`title: "${title}"`));
  assert.ok(featuredOrder.every((position, index) => position >= 0 && (index === 0 || position > featuredOrder[index - 1])), "featured releases should follow the requested release order");
  assert.match(html, /src="\/projects\/bible-recorder-splash\.png"/);
  assert.match(html, /src="\/projects\/work-day-with-god\.png"/);
  assert.match(html, /src="\/projects\/words-of-yeshua-android--splash\.png"/);
  assert.match(html, /src="\/projects\/words-of-yeshua-android--banner\.png"/);
  assert.match(html, /src="\/projects\/public-nuisance-banner\.png"/);
  assert.doesNotMatch(homepageSource, /public-nuisance-featured\.png/);
  assert.match(html, /src="\/projects\/chainbreaker-splash\.png"/);
  assert.doesNotMatch(html, /src="\/projects\/(?:work-day-with-god-slides|words-of-yeshua-slides)\/viewingmode\//);
  assert.doesNotMatch(homepageSource, /featuredSlides|wordsOfYeshuaSlides|chainBreakerSlides|bibleRecorderSlides|setFeaturedSlide|activeFeaturedSlide/);
  assert.doesNotMatch(html, /circle\.png/);
  assert.doesNotMatch(homepageSource, /circle\.png/);
  assert.match(globalStyles, /\.hero-feature\{left:-25%;width:min\(460px,100%\);padding:0;background:transparent;border:0;box-shadow:none;transform:scale\(1\.2\);transform-origin:50% 50%/);
  assert.match(globalStyles, /\.hero-feature:hover\{transform:scale\(1\.2\)/);
  assert.match(globalStyles, /\.hero-feature \.featured-release-card\.is-active\{[^}]*translateZ\(75px\) scale\(1\)/);
  assert.match(globalStyles, /\.hero-feature \.featured-release-card\.is-previous\{[^}]*opacity:1[^}]*filter:saturate\(\.66\) brightness\(\.72\)[^}]*rotateY\(30deg\) scale\(\.72\)/);
  assert.match(globalStyles, /\.hero-feature \.featured-release-card\.is-next\{[^}]*opacity:1[^}]*filter:saturate\(\.78\) brightness\(\.82\)[^}]*rotateY\(-30deg\) scale\(\.72\)/);
  assert.match(globalStyles, /\.featured-orbit-base\{[^}]*left:50%[^}]*bottom:-83px[^}]*width:480px[^}]*height:480px[^}]*overflow:visible[^}]*clip-path:none/);
  assert.match(globalStyles, /\.featured-orbit-base-image\{[^}]*left:12px[^}]*top:12px[^}]*width:456px[^}]*height:456px[^}]*clip-path:none/);
  assert.match(globalStyles, /\.featured-orbit-card-track\{position:absolute;inset:0;transform-style:preserve-3d\}/);
  assert.match(globalStyles, /\.featured-orbit-system:after\{[^}]*left:50%[^}]*width:468px[^}]*transform:translateX\(-50%\)/);
  assert.match(globalStyles, /\.featured-orbit-base\{width:620px;height:620px;bottom:-116px\}/);
  assert.match(globalStyles, /\.featured-orbit-base-image\{width:596px;height:596px\}/);
  assert.match(globalStyles, /\.featured-orbit-system:after\{width:600px;height:138px;bottom:28px\}/);
  assert.match(globalStyles, /\.featured-orbit-base\{width:820px;height:820px;bottom:-166px\}/);
  assert.match(globalStyles, /\.featured-orbit-base-image\{width:796px;height:796px\}/);
  assert.match(globalStyles, /\.featured-orbit-system:after\{width:800px;height:174px;bottom:28px\}/);
  assert.match(globalStyles, /\.hero-feature\{top:15%;transform:scale\(1\.02\)\}/);
  assert.match(globalStyles, /\.featured-orbital-stage\{height:476px;min-height:476px\}/);
  assert.match(globalStyles, /\.hero-feature \.featured-release-card\{width:212px;max-width:212px\}/);
  assert.match(html, /data-release-id="words-of-yeshua"/);
  assert.match(globalStyles, /\.hero-feature \.featured-release-card\[data-release-id="words-of-yeshua"\] img\{object-fit:cover\}/);
  assert.match(globalStyles, /@media\(max-width:760px\)\{\.featured-orbital-stage\{height:472px;min-height:472px\}\.hero-feature \.featured-release-card\{width:180px;max-width:180px\}/);
  assert.match(globalStyles, /@media\(max-width:430px\)\{\.featured-orbital-stage\{height:438px;min-height:438px\}\.hero-feature \.featured-release-card\{width:166px;max-width:166px\}/);
  assert.match(globalStyles, /\.featured-orbit-base\{width:min\(578px,calc\(100vw - 24px\)\);height:min\(578px,calc\(100vw - 24px\)\)/);
  assert.match(globalStyles, /\.featured-orbit-base\{width:min\(700px,calc\(100vw - 32px\)\);height:min\(700px,calc\(100vw - 32px\)\);bottom:-142px\}/);
  assert.match(globalStyles, /\.featured-orbit-base-image\{left:4%;top:4%;width:92%;height:92%\}/);
  assert.match(globalStyles, /\.featured-orbit-system:after\{width:680px;height:148px;bottom:26px\}/);
  assert.match(globalStyles, /\.hero-feature\{top:25%\}/);
  assert.match(globalStyles, /\.featured-orbital-stage\{height:560px;min-height:560px\}/);
  assert.match(globalStyles, /\.hero-feature \.featured-release-card\{width:250px;max-width:250px;height:auto;aspect-ratio:2040\/4000\}/);
  assert.match(globalStyles, /@media\(max-width:760px\)\{\.hero-feature\{left:0;display:block/);
  assert.match(html, /Featured release/);
  assert.match(html, /Words of Yeshua/);
  assert.match(html, /Public Nuisance/);
  assert.match(html, /07(?:<!-- -->)? cards/);
  assert.match(html, /data-release-id="the-islamic-dilemma"/);
  assert.match(html, /src="\/projects\/dilemma\.png"/);
  assert.match(html, /The Islamic Dilemma/);
  assert.match(html, /href="\/projects\/bible-recorder-note-taker"/);
  assert.doesNotMatch(globalStyles, /\.featured-release-card-2::after/);
  assert.doesNotMatch(globalStyles, /featured-card-track-spin/);
  assert.match(homepageSource, /setSelectedReleaseIndex\(\(current\) => \(current \+ 1\) % featuredReleases\.length\)/);
  assert.match(html, /href="https:\/\/github\.com\/mcographics\/WordsofYeshua"/);
  assert.match(html, /src="\/projects\/unified-ai-studio-logo\.png"/);
  assert.match(html, /alt="Unified AI Studio project preview"/);
  assert.match(html, /src="\/projects\/space-eye\.png"/);
  assert.match(html, /alt="Space Eye project preview"/);
  assert.match(html, /Creative Whiteboard/);
  assert.match(html, /src="\/projects\/creative-whiteboard\.png"/);
  assert.match(html, /alt="Creative Whiteboard project preview"/);
  assert.match(html, /href="https:\/\/github\.com\/mcographics\/CreativeWhiteboard"/);
  assert.match(html, /Dossier Builder/);
  assert.match(html, /In development/);
  assert.match(html, /src="\/projects\/dossier-builder\.png"/);
  assert.match(html, /alt="Dossier Builder project preview"/);
  assert.match(html, /href="https:\/\/github\.com\/mcographics\/Dosseir-Builder"/);
  assert.doesNotMatch(html, /Project Database/);
  assert.doesNotMatch(html, /src="\/projects\/project-database\.png"/);
  assert.match(html, /GamingBible/);
  assert.match(html, /src="\/projects\/gamingbible\.png"/);
  assert.match(html, /href="https:\/\/github\.com\/mcographics\/GamingBible"/);
  assert.match(html, /Public Nuisance/);
  const publicNuisanceCardStart = html.indexOf('data-project-title="Public Nuisance"');
  const publicNuisanceCardEnd = html.indexOf("</article>", publicNuisanceCardStart);
  assert.match(html.slice(publicNuisanceCardStart, publicNuisanceCardEnd), /src="\/projects\/public-nuisance-card-banner\.png"/);
  assert.match(html, /href="https:\/\/github\.com\/mcographics\/REALLIFENEWS--GTA-STYLED-"/);
  assert.match(html, /aria-label="Download Public Nuisance"/);
  assert.match(html, /Character Profile Maker/);
  assert.match(html, /src="\/projects\/character-profile-maker\.png"/);
  assert.match(html, /alt="Character Profile Maker project preview"/);
  const characterCardStart = html.indexOf('data-project-title="Character Profile Maker"');
  const characterCardEnd = html.indexOf("</article>", characterCardStart);
  assert.ok(characterCardStart >= 0 && characterCardEnd > characterCardStart, "Character Profile Maker card should be rendered");
  assert.match(html.slice(characterCardStart, characterCardEnd), /class="project-lock private"[^>]*>Private<\/span>/);
  assert.match(html, /Releases Available/);
  const filterNames = ["Releases Available", "All", "Applications and Tools", "Creative and Development", "Research and Innovation", "Faith-Based"];
  const filterPositions = filterNames.map((name) => html.indexOf(`data-filter="${name}"`));
  assert.ok(filterPositions.every((index, position) => index >= 0 && (position === 0 || filterPositions[position - 1] < index)), "portfolio tabs should have the five requested labels, in order");
  assert.equal((html.match(/data-filter="/g) ?? []).length, 6, "there should be exactly six portfolio filter tabs");
  assert.equal((html.match(/data-categories="Applications and Tools(?: \| [^"]*)?"/g) ?? []).length, 15);
  assert.equal((html.match(/data-categories="Creative and Development(?: \| [^"]*)?"/g) ?? []).length, 4);
  assert.equal((html.match(/data-categories="Research and Innovation(?: \| [^"]*)?"/g) ?? []).length, 3);
  assert.match(html, /data-filter="Faith-Based"[^>]*>Faith-Based<span class="filter-count">8<\/span>/);
  assert.match(html, /data-filter="All"[^>]*>All<span class="filter-count">22<\/span>/);
  assert.match(homepageSource, /useState<ProjectFilter>\("All"\)/);
  assert.match(homepageSource, /category === "Faith-Based" \? faithBasedProjects\.has\(project\.title\)/);
  assert.match(homepageSource, /filter === "faith-based" \? "Faith-Based"/);
  for (const name of [
    "The Islamic Dilemma", "Work Day with God", "ChainBreaker", "Bible Recorder & Note Taker",
    "From Islam to Christ", "Words of Yeshua", "Truth News", "Grace Seek",
  ]) {
    assert.ok(html.includes(`data-project-title="${name.replaceAll("&", "&amp;")}" data-categories="Applications and Tools | Faith-Based"`), `${name} should remain in Applications and Tools and appear in Faith-Based`);
  }
  const photoNestCardStart = html.indexOf('data-project-title="PhotoNest"');
  const photoNestCardEnd = html.indexOf("</article>", photoNestCardStart);
  assert.ok(photoNestCardStart >= 0 && photoNestCardEnd > photoNestCardStart, "PhotoNest card should be rendered");
  assert.match(html.slice(photoNestCardStart, photoNestCardEnd), /class="project-status status-in-development"[^>]*><i><\/i>In development<\/div>/);
  assert.match(html.slice(photoNestCardStart, photoNestCardEnd), /class="project-lock private"[^>]*>Private<\/span>/);
  assert.match(html.slice(photoNestCardStart, photoNestCardEnd), /src="\/projects\/banner\.png"/);
  assert.match(html, /data-project-title="ChainBreaker"/);
  assert.match(html, /ChainBreaker-0\.0\.4\.apk/);
  const projectCards = [...html.matchAll(/<article class="project-card"[\s\S]*?<\/article>/g)].map((match) => match[0]);
  assert.equal(projectCards.length, 22, "all 22 project cards should render by default");
  assert.equal(projectCards.filter((card) => /class="site-share project-share"/.test(card)).length, projectCards.length, "every project card should offer sharing");
  const tanyaCard = projectCards.find((card) => /data-project-title="TanyaOS"/.test(card));
  assert.ok(tanyaCard, "TanyaOS card should be rendered");
  assert.match(tanyaCard, /class="site-share project-share"/);
  const chainBreakerCard = projectCards.find((card) => /data-project-title="ChainBreaker"/.test(card)) ?? "";
  assert.match(chainBreakerCard, /aria-label="Share ChainBreaker \| Majestic Creations"[^>]*>Share<\/button>/);
  assert.doesNotMatch(chainBreakerCard, /aria-label="Share ChainBreaker \| Majestic Creations"[^>]*>[^<]*↗/);
  assert.match(html, /data-filter="Applications and Tools"[^>]*>Applications and Tools<span class="filter-count">15<\/span>/);
  assert.match(html, /data-filter="Creative and Development"[^>]*>Creative and Development<span class="filter-count">4<\/span>/);
  assert.match(html, /data-filter="Research and Innovation"[^>]*>Research and Innovation<span class="filter-count">3<\/span>/);
  assert.match(html, /data-project-title="FieroLink GT" data-categories="Applications and Tools \| Automotive"/);
  const fieroCardStart = html.indexOf('data-project-title="FieroLink GT"');
  const fieroCardEnd = html.indexOf("</article>", fieroCardStart);
  assert.match(html.slice(fieroCardStart, fieroCardEnd), />Experiments<\/span>/);
  assert.match(html, /src="\/projects\/fierolink-gt\.png"/);
  assert.match(html.slice(fieroCardStart, fieroCardEnd), /class="project-lock private"[^>]*>Private<\/span>/);
  assert.match(html, /Windows Fiero telemetry prototype/);
  assert.match(html, /receive-only ALDL serial transport, raw capture monitoring/);
  assert.match(html, /href="mailto:majesticcreationsottawa@outlook\.com\?subject=FieroLink%20GT%20access%20request"[^>]*aria-label="Request access to FieroLink GT"/);
  assert.match(html, />Request Required<\/a>/);
  assert.match(html, /data-project-title="TanyaOS" data-categories="Research and Innovation \| Experiments"/);
  assert.match(html, /data-project-title="BridgeForge" data-categories="Research and Innovation \| Unreal Engine \| Ecosystems"/);
  const bridgeForgeCard = html.match(/<article class="project-card"[^>]*data-project-title="BridgeForge"[\s\S]*?<\/article>/)?.[0];
  assert.ok(bridgeForgeCard, "BridgeForge project card should exist");
  assert.match(bridgeForgeCard, /class="project-status status-in-development"[^>]*>[^<]*<i><\/i>In development<\/div>/);
  assert.match(html, /data-project-title="Truth News" data-categories="Applications and Tools \| Faith-Based"/);
  assert.match(html, /data-project-title="Creative Whiteboard" data-categories="Creative and Development"/);
  assert.match(html, /data-project-title="Work Day with God" data-categories="Applications and Tools \| Faith-Based"/);
  assert.match(html, /data-project-title="Netrunner-Launcher" data-categories="Applications and Tools \| Experiments"/);
  assert.match(html, /class="release-label full">Releases Available/);
  assert.match(html, /class="release-label short">Releases/);
  assert.equal((html.match(/project-status status-release-available/g) ?? []).length, 7);
  assert.match(html, /class="project-status-list"/);
  assert.match(html, /class="project-status-group group-release-available"/);
  assert.match(html, /id="status-release-available">Release available/);
  assert.match(html, /id="status-public-project">Public project/);
  assert.match(html, /id="status-in-development">In development/);
  assert.doesNotMatch(html, /id="status-building">Building/);
  assert.match(html, /id="status-research-project">Research project/);
  assert.doesNotMatch(html, />Released</);
  assert.doesNotMatch(html, /Active release/);
  assert.doesNotMatch(html, /Active development/);
  assert.match(html, /project-status status-release-available/);
  assert.match(html, /project-status status-in-development/);
  const lastRelease = html.lastIndexOf("project-status status-release-available");
  const firstPublic = html.indexOf("project-status status-public-project");
  const firstDevelopment = html.indexOf("project-status status-in-development");
  const firstResearch = html.indexOf("project-status status-research-project");
  assert.ok(lastRelease < firstPublic, "release cards should appear before public projects");
  assert.ok(firstPublic < firstDevelopment, "public projects should appear before development projects");
  assert.ok(firstDevelopment < firstResearch, "development projects should appear before research projects");
  assert.match(html, /src="\/brand\/github-invertocat-white\.png"/);
  assert.doesNotMatch(html, /aria-label="Open [^"]+">↗<\/a>/);
  assert.match(html, /href="https:\/\/github\.com\/mcographics\/Netrunner-Launcher"/);
  assert.match(html, /src="\/projects\/netrunner-launcher-banner-v1\.png"/);
  assert.doesNotMatch(html, /href="https:\/\/github\.com\/mcographics\/Re-TUI"/);
  assert.doesNotMatch(html, /href="https:\/\/re-tui\.pages\.dev"/);
  assert.equal((html.match(/project-lock private/g) ?? []).length, expectedPrivateProjects);
  assert.equal((html.match(/>Private<\/span>/g) ?? []).length, expectedPrivateProjects);
  assert.equal((html.match(/project-lock public/g) ?? []).length, Object.values(repositoryStatus.repositories).filter((repository) => repository.visibility === "PUBLIC").length);
  assert.equal((html.match(/>Public<\/span>/g) ?? []).length, Object.values(repositoryStatus.repositories).filter((repository) => repository.visibility === "PUBLIC").length);
  assert.equal((html.match(/>Studio project<\/span>/g) ?? []).length, 0);
  assert.equal((html.match(/version availability/g) ?? []).length, 22);
  assert.equal((html.match(/Windows version available/g) ?? []).length, 16);
  assert.equal((html.match(/Windows version not available/g) ?? []).length, 6);
  assert.equal((html.match(/Android version available/g) ?? []).length, 8);
  assert.match(html, /The Islamic Dilemma/);
  assert.match(html, /src="\/projects\/islamic-dilemma-banner\.png"/);
  assert.match(html, /Android production release/);
  assert.match(html, /href="https:\/\/github\.com\/mcographics\/Islamic-Dilemma-Production\/releases\/download\/v0\.2\.3\/Islamic-Dilemma-0\.2\.3\.apk"/);
  assert.match(html, /Netrunner-Launcher version availability[\s\S]{0,900}Windows version not available[\s\S]{0,900}Android version available/);
  assert.match(html, /TanyaOS version availability[\s\S]{0,1500}Windows version not available[\s\S]{0,1500}Linux version not available[\s\S]{0,1500}Android version not available[\s\S]{0,1500}iOS version not available/);
  assert.match(html, /Work Day with God version availability/);
  assert.match(html, /aria-label="Choose a version of Work Day with God"/);
  assert.match(html, /aria-label="The Islamic Dilemma version availability"/);
  assert.match(html, /aria-label="Android version available"/);
  for (const slug of ["the-islamic-dilemma", "unified-ai-studio", "fierolink-gt", "creative-whiteboard", "comic-organizer", "dossier-builder", "truth-news", "netrunner-launcher", "bridgeforge", "grace-seek", "space-eye", "tanyaos", "workspaces", "gamingbible", "character-profile-maker", "bible-recorder-note-taker"]) {
    assert.match(html, new RegExp(`href="/projects/${slug}"`), slug);
  }
  assert.match(html, /aria-label="Choose a version of Words of Yeshua"/);
  assert.match(homepageSource, /release-modal-close/);
  assert.match(homepageSource, /event\.key === "Escape"/);
  assert.match(homepageSource, /target="_blank" rel="noopener noreferrer" download className="release-version-button"/);
  assert.match(homepageSource, /id: "words-of-yeshua", title: "Words of Yeshua", eyebrow: "Scripture study application", href: "\/projects\/words-of-yeshua"/);
  assert.match(homepageSource, /image: "\/projects\/work-day-with-god\.png"/);
  assert.doesNotMatch(homepageSource, /work-day-with-god-slides\/00-work-day-with-god-cover\.png/);
  assert.doesNotMatch(homepageSource, /work-day-with-god-featured\.png/);
  assert.doesNotMatch(homepageSource, /words_of_yeshua_\d+_cropped\.png/);
  assert.equal((html.match(/class="project-download"/g) ?? []).length, 8);
  assert.equal((html.match(/>Download<\/a>/g) ?? []).length, 4);
  assert.equal((html.match(/>Choose Version<\/button>/g) ?? []).length, 4);
  assert.doesNotMatch(html, /class="project-download">↓/);
  assert.match(homepageSource, /title: "FieroLink GT"/);
  assert.match(homepageSource, /workDayReleases\.windows\.version/);
  assert.match(homepageSource, /workDayReleases\.android\.version/);
  assert.match(homepageSource, /workDayReleases\.linux\.version/);
  assert.match(globalStyles, /\.project-download\{[^}]*padding:0;border:0;background:transparent/);
  assert.match(globalStyles, /\.project-actions>a:not\(\.project-download\):not\(\.project-lock\)\{/);
  assert.match(globalStyles, /\.project-share \.site-share-toggle\{width:auto;min-width:62px;height:36px/);
  assert.match(globalStyles, /\.project-card:has\(\.project-share \.share-menu\)\{z-index:20;overflow:visible\}/);
  assert.doesNotMatch(globalStyles, /\.project-download\{[^}]*border:1px/);
  assert.match(html, /Dossier Builder version availability/);
  assert.match(html, /Character Profile Maker version availability/);
  assert.match(html, /Linux version available/);
  assert.match(html, /DEB · RPM · AppImage/);
  assert.match(html, /Android version available/);
  assert.match(html, /iOS version not available/);
  assert.doesNotMatch(html, /alt="Project Database project preview"/);
  assert.doesNotMatch(html, /href="https:\/\/github\.com\/mcographics\/ProjectDatabase"/);
  assert.doesNotMatch(html, /Your site is taking shape|Building your site/);
});

test("renders the current From Islam to Christ public release page", async () => {
  const response = await render("/projects/from-darkness-to-light");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<title>From Islam to Christ \| Majestic Creations<\/title>/i);
  assert.match(html, /Official GitHub release/);
  assert.match(html, /From Islam to Christ v0\.2\.28 is the latest public Windows and Android release on GitHub/);
  assert.match(html, /From-Islam-to-Christ-0\.2\.28-x64\.exe/);
  assert.match(html, /From-Islam-to-Christ-0\.2\.28\.apk/);
  assert.match(html, /softwareVersion":"0\.2\.28 \(Windows x64\), 0\.2\.28 \(Android 7\.0\+\)"/);
  assert.match(html, /href="https:\/\/github\.com\/mcographics\/FromIslamtoChrist\/releases\/tag\/v0\.2\.28"/);
});

test("provides a persistent celestial light theme while keeping dark as default", () => {
  assert.match(globalStyles, /html\[data-theme="light"\]\{color-scheme:light;/);
  assert.match(globalStyles, /--night:#efede7/);
  assert.match(globalStyles, /--ink:#102b5f/);
  assert.match(globalStyles, /--gold:#b98822/);
  assert.match(globalStyles, /linear-gradient\(135deg,#efede7 0%,#e4e8ec 46%,#c5d1e2 100%\)/);
  assert.doesNotMatch(globalStyles, /html\[data-theme="light"\] body\{background:#f8fbff/);
  assert.match(globalStyles, /html\[data-theme="light"\] \.filter-bar button\{background:#eceae4/);
  assert.match(globalStyles, /html\[data-theme="light"\] \.filter-bar button\.active\{background:#cdd7e4/);
  assert.match(globalStyles, /html\[data-theme="light"\] \.filter-bar button\.release-filter\{background:#e2e8df/);
  assert.match(globalStyles, /html\[data-theme="light"\] \.hero-actions \.button\.ghost\{color:#111/);
  assert.match(globalStyles, /html\[data-theme="light"\] \.hero-actions \.button\.ghost:hover\{color:#111/);
  assert.match(globalStyles, /html\[data-theme="light"\] \.support \.button\.ghost\{color:#111/);
  assert.match(globalStyles, /html\[data-theme="light"\] \.support \.button\.ghost:hover\{color:#111/);
  assert.match(globalStyles, /\.theme-toggle\{height:38px/);
});

test("provides persistent visual accessibility preferences", async () => {
  const html = await (await render()).text();
  assert.match(html, /Skip to main content/);
  assert.match(html, /id="main-content" tabindex="-1"/);
  assert.match(globalStyles, /html\[data-high-contrast\]/);
  assert.match(globalStyles, /html\[data-color-vision="protanopia"\] #main-content\{filter:url\(#color-filter-protanopia\)\}/);
  assert.match(globalStyles, /html\[data-color-vision="deuteranopia"\] #main-content\{filter:url\(#color-filter-deuteranopia\)\}/);
  assert.match(globalStyles, /html\[data-color-vision="tritanopia"\] #main-content\{filter:url\(#color-filter-tritanopia\)\}/);
  assert.match(html, /color-filter-protanopia/);
  const colorMatrices = [...html.matchAll(/<filter id="color-filter-(?:protanopia|deuteranopia|tritanopia)"[^>]*><feColorMatrix values="([^"]+)"/g)];
  assert.equal(colorMatrices.length, 3);
  for (const [, values] of colorMatrices) {
    const matrix = values.trim().split(/\s+/).map(Number);
    assert.equal(matrix.length, 20);
    assert.deepEqual(matrix.slice(15), [0, 0, 0, 1, 0], "color-vision filters must preserve source opacity");
  }
  assert.match(globalStyles, /html\[data-link-underline\]/);
  assert.match(globalStyles, /html\[data-reduce-motion\]/);
  assert.match(globalStyles, /html\[data-text-size="large"\] body\{zoom:1\.125\}/);
  assert.match(globalStyles, /\.accessibility-switch>button\[aria-checked="true"\]/);
  assert.match(globalStyles, /:where\(a,button,input,select\):focus-visible/);
});

test("keeps complete project artwork visible on phones", async () => {
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(css, /@media\(max-width:760px\).*?\.project-media,.featured \.project-media\{height:auto;aspect-ratio:16\/9;/s);
  assert.match(css, /\.project-media>img,\.featured \.project-media>img,\.project-media>picture>img,\.featured \.project-media>picture>img\{object-fit:contain!important;object-position:center!important;transform:none!important\}/);
  assert.doesNotMatch(css, /@media\(max-width:480px\).*?\.project-media,.featured \.project-media\{height:290px\}/s);
});

test("uses the supplied Work Day with God card banner", async () => {
  const banner = await readFile(new URL("../public/projects/work-day-with-god-card-banner.png", import.meta.url));
  assert.equal(createHash("sha256").update(banner).digest("hex"), "e2f753c7871edf4288af3dd4f139a1e41c6d2df0ae64a5ef88cad1f126e686ab");
  assert.match(globalStyles, /\.project-card\[data-project-title="Work Day with God"\] \.project-media>img\{object-fit:contain;object-position:center;transform:none\}/);
  assert.match(globalStyles, /@media\(max-width:760px\)\{\.project-card\[data-project-title="Work Day with God"\] \.project-media,\.project-card\[data-project-title="Public Nuisance"\] \.project-media\{aspect-ratio:16\/9\}/);
  assert.match(globalStyles, /\.project-card\[data-project-title="Work Day with God"\] \.project-media>img,\.project-card\[data-project-title="Public Nuisance"\] \.project-media>img\{object-fit:contain!important;object-position:center!important;transform:none!important\}/);
});

test("uses the complete Public Nuisance card banner", async () => {
  const banner = await readFile(new URL("../public/projects/public-nuisance-card-banner.png", import.meta.url));
  assert.equal(createHash("sha256").update(banner).digest("hex"), "619dba59c52f0a53e2aa5e4051e3503ed9c0af6c7c7b60690f6f5743676b2975");
  assert.match(globalStyles, /\.project-card\[data-project-title="Public Nuisance"\] \.project-media>img\{object-fit:contain;object-position:center;transform:none\}/);
});

test("uses the current supplied Grace Seek banner and preserves its full curved layout", async () => {
  const banner = await readFile(new URL("../public/projects/grace-seek.png", import.meta.url));
  assert.equal(createHash("sha256").update(banner).digest("hex"), "c790361cbe64f59b79702c2e426b858b6b55d2eb1aaa3ccfaf9df90976ef85d4");
  const html = await (await render()).text();
  assert.match(html, /data-project-title="Grace Seek"[\s\S]*?src="\/projects\/grace-seek\.png"/);
  assert.match(globalStyles, /\.project-card\[data-project-title="Grace Seek"\] \.project-media>img\{object-fit:contain;object-position:center;transform:none\}/);
  assert.match(globalStyles, /\.project-card\[data-project-title="Grace Seek"\] \.project-media\{aspect-ratio:16\/9\}/);
  assert.match(globalStyles, /\.project-card\[data-project-title="Grace Seek"\] \.project-media>img\{object-fit:contain!important;object-position:center!important;transform:none!important\}/);
  assert.match(globalStyles, /\.project-media,\.hero-feature,\.featured-post img,\.post-card>img,\.article-cover,\.product-cover,\.product-related>img\{border-radius:18px\}/);
});

test("uses the supplied Truth News banner", async () => {
  const banner = await readFile(new URL("../public/projects/truth-news.png", import.meta.url));
  assert.equal(createHash("sha256").update(banner).digest("hex"), "ac3867415078acdec5cc8dafb0bb0be6769ab333ffce0845c6f760bab2be0ef4");
  const html = await (await render()).text();
  assert.match(html, /data-project-title="Truth News"[\s\S]*?src="\/projects\/truth-news\.png"/);
});

test("uses the supplied Space Eye banner", async () => {
  const banner = await readFile(new URL("../public/projects/space-eye.png", import.meta.url));
  assert.equal(createHash("sha256").update(banner).digest("hex"), "1919081fe913045762f393a2b4e4fa67492468b9410bcf2cc1a5eb1757927659");
  const html = await (await render()).text();
  assert.match(html, /data-project-title="Space Eye"[\s\S]*?src="\/projects\/space-eye\.png"/);
});

test("renders the supplied BridgeForge screenshot", async () => {
  const html = await (await render()).text();
  assert.match(html, /src="\/projects\/bridgeforge\.png"/);
  assert.match(html, /alt="BridgeForge project preview"/);
});

test("renders the About Me biography page", async () => {
  const response = await render("/about");
  assert.equal(response.status, 200);
  const html = await response.text();
  assertSharedMobileNavigation(html);
  assert.match(html, /<title>About Me \| Majestic Creations<\/title>/i);
  assert.match(html, /src="\/about\/kenneth-salmon\.png"/);
  assert.match(html, /alt="Portrait of Kenneth Salmon"/);
  assert.match(html, /href="https:\/\/x\.com\/_KennethSalmon"/);
  assert.match(html, /@_KennethSalmon/);
  assert.match(html, /class="social-verified-badge" aria-label="Verified X account"/);
  assert.match(html, /Follow Kenneth Salmon on X at _KennethSalmon/);
  assert.match(html, /Kenneth Salmon on EveryExpert/);
  assert.match(aboutPageSource, /className="portrait-social-row"/);
  assert.match(aboutPageSource, /className="about-socials"[\s\S]*className="everyexpert-profile"/);
  assert.match(globalStyles, /\.portrait-social-row\{display:grid;grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\)/);
  assert.match(globalStyles, /@media\(max-width:600px\)\{\.portrait-social-row\{display:block\}/);
  assert.match(everyExpertEmbedSource, /https:\/\/www\.everyexpert\.com\/embed\/kennethsalmon\.js/);
  assert.match(everyExpertEmbedSource, /container\.replaceChildren\(script\)/);
  assert.match(everyExpertEmbedSource, /script\.dataset\.theme = "dark"/);
  assert.match(everyExpertEmbedSource, /document\.documentElement\.dataset\.theme !== "light"/);
  assert.match(everyExpertEmbedSource, /MutationObserver\(loadEmbed\)/);
  assert.match(html, /multidisciplinary digital creative/);
  assert.match(html, /Creative Digital Media/);
  assert.match(html, /2012 through 2024/);
  assert.match(html, /Beginning in 2025/);
  assert.match(html, /take an idea, learn what is necessary to build it, and turn it into something real/);
  assert.doesNotMatch(html, /Biography content to be supplied|Absolutely — this version/);
  assert.doesNotMatch(html, /<strong>/);
  assert.doesNotMatch(html, /Photograph coming soon|Biography photograph placeholder/);
  assert.match(html, /aria-current="page">About Me<\/a>/);
  assert.match(html, /Portfolios &amp; Socials/);
  assert.doesNotMatch(html, /Connect \/ View Portfolios/);
});

test("renders the Contact Us form and delivery target", async () => {
  const response = await render("/contact");
  assert.equal(response.status, 200);
  const html = await response.text();
  assertSharedMobileNavigation(html);
  assert.match(html, /<title>Contact Us \| Majestic Creations<\/title>/i);
  assert.match(html, /<h1 id="contact-heading">Contact<br[^>]*><em>us\.<\/em><\/h1>/);
  assert.match(html, /<form\b(?=[^>]*\bid="contact-form")(?=[^>]*\bclass="contact-form")[^>]*\baction="https:\/\/formsubmit\.co\/majesticcreationsottawa@outlook\.com" method="POST">/);
  assert.match(html, /name="name"/);
  assert.match(html, /id="contact-name"[^>]*required/);
  assert.match(html, /name="email"/);
  assert.match(html, /id="contact-email"[^>]*type="email"[^>]*required/);
  assert.match(html, /name="project"/);
  assert.match(html, /name="message"/);
  assert.match(html, /id="contact-message"[^>]*required/);
  assert.match(html, /name="_next" value="http:\/\/localhost:3000\/contact\?sent=1#contact-form-heading"/);
  assert.match(html, /majesticcreationsottawa@outlook\.com/);
  assert.match(html, /href="\/contact">Contact Us<\/a>/);
});

test("renders the Majestic Creations blog", async () => {
  const response = await render("/blog");
  assert.equal(response.status, 200);
  const html = await response.text();
  assertSharedMobileNavigation(html);
  assert.match(html, /<title>Blog \| Majestic Creations<\/title>/i);
  assert.match(html, /The Majestic/);
  assert.match(html, /Journal\./);
  assert.match(html, /Welcome to the Majestic Creations Journal/);
  assert.match(html, /<span class="post-number">00 - Start<\/span>/);
  assert.match(html, /href="\/blog\/welcome-to-majestic-creations"/);
  const cards = [...html.matchAll(/<a class="post-card" href="([^"]+)"><span class="post-number">(\d+)<\/span>/g)];
  assert.deepEqual(cards.map(([, , number]) => Number(number)), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(cards[0][1], "/blog/journey-with-jesus-creative-collaboration");
  assert.equal(cards[7][1], "/blog/forgemcp-a-careful-bridge-between-creative-tools");
  assert.match(html, /class="blog-pagination"/);
  assert.match(html, /href="\/blog\/page\/2"/);
  assert.match(html, /Ideas · Process · Progress/);
  assert.match(html, /href="\/blog\/category\/studio-journal"/);
  assert.match(html, /href="\/blog\/tag\/creative-technology"/);
  assert.match(html, /href="\/rss\.xml"/);
  assert.doesNotMatch(html, /comments|giscus/i);
});

test("credits the original Blender Skills author in the ForgeMCP update", async () => {
  const response = await render("/blog/forgemcp-codex-blender-skills-2026-10-29");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Bringing Blender Production Skills Into ForgeMCP/);
  assert.match(html, /Arjun Shukla/);
  assert.match(html, /@arjun988/);
  assert.match(html, /https:\/\/github\.com\/arjun988\/blender-skills/);
  assert.match(html, /record=26e515ea7e01b326/);
});

test("renders an individual blog article", async () => {
  const response = await render("/blog/welcome-to-majestic-creations");
  assert.equal(response.status, 200);
  const html = await response.text();
  assertSharedMobileNavigation(html);
  assert.match(html, /<title>Welcome to the Majestic Creations Journal \| Majestic Creations<\/title>/i);
  assert.match(html, /The portfolio shows the finished work/);
  assert.match(html, /What you will find here/);
  assert.match(html, /<blockquote>/);
  assert.match(html, /1 min read/);
  assert.match(html, /property="og:type" content="article"/i);
  assert.match(html, /property="article:published_time" content="2026-08-25T12:00:00Z"/i);
  assert.match(html, /Continue the conversation/);
  assert.match(html, /href="discord:\/\/-\/channels\/1533387552092848248\/1551321519286780034"/);
  assert.doesNotMatch(html, /majesticcreations\.org\/discussions/);
});

test("links the current TanyaOS Examiner update from the project page", async () => {
  const response = await render("/blog/tanyaos-brain-memory-neural-field-2026-09-28");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Brain Atlases, Memory Mode, and a Measured Startup/);
  assert.match(html, /1,790 dendritic spines/);
  assert.match(html, /The current code does <strong>not<\/strong>\s*pass that visual quality gate yet/);
  assert.match(html, /11\.862 seconds\s*total including atlas asset loading/);
  assert.match(html, /access may be\s*restricted/);

  const projectResponse = await render("/projects/tanyaos");
  assert.equal(projectResponse.status, 200);
  const projectHtml = await projectResponse.text();
  assert.match(projectHtml, /A structured Examiner\./);
  assert.match(projectHtml, /<a class="tanya-button" href="\/blog\/tanyaos-examiner-structured-cognitive-evaluation-2026-10-05\/">Read the Examiner update/);
});

test("renders paginated blog archive pages", async () => {
  const firstPageResponse = await render("/blog");
  assert.equal(firstPageResponse.status, 200);
  const firstPageHtml = await firstPageResponse.text();
  const firstArchiveStart = firstPageHtml.indexOf('class="post-archive"');
  assert.notEqual(firstArchiveStart, -1);
  const response = await render("/blog/page/2");
  assert.equal(response.status, 200);
  const html = await response.text();
  const secondArchiveStart = html.indexOf('class="post-archive"');
  assert.notEqual(secondArchiveStart, -1);
  // New posts can move the original fixtures onto the next archive page.
  const archiveCards = (pageHtml, start) => [...pageHtml.slice(start).matchAll(/<a class="post-card" href="([^"]+)"/g)].map((match) => match[1]);
  const firstCards = archiveCards(firstPageHtml, firstArchiveStart);
  const secondCards = archiveCards(html, secondArchiveStart);
  const orderedCards = [...firstCards, ...secondCards];
  assert.equal(new Set(orderedCards).size, orderedCards.length, "archive pages must not repeat cards");
  const requiredOrder = [
    "/blog/forgemcp-inspecting-a-1001-node-blueprint",
    "/blog/forgemcp-a-careful-bridge-between-creative-tools",
    "/blog/jasperprism-render-transform-realize-light",
    "/blog/tanyaos-examiner-structured-cognitive-evaluation-2026-10-05",
  ].map((slug) => orderedCards.indexOf(slug));
  assert.ok(requiredOrder.every((position, index) => position >= 0 && (index === 0 || position > requiredOrder[index - 1])));
  assertSharedMobileNavigation(html);
  assert.match(html, /<title>Blog · Page 2 \| Majestic Creations<\/title>/i);
  assert.match(html, /More from/);
  assert.match(html, /behind the work/);
  assert.match(html, /class="blog-pagination"/);
  assert.match(html, /aria-current="page">2<\/span>/);
  assert.match(html, /href="\/blog\/page\/3"/);
  assert.match(html, /href="\/blog"[^>]*aria-label="Previous blog page"/);

  assert.match(html, /TanyaOS: Building an Original Cognitive Engine/);
  assert.match(html, /href="\/blog\/tanyaos-original-cognitive-engine-2026-10-01"/);
  assert.match(html, /href="\/blog\/tanyaos-brain-memory-neural-field-2026-09-28"/);

  const thirdPageResponse = await render("/blog/page/3");
  assert.equal(thirdPageResponse.status, 200);
  const thirdPageHtml = await thirdPageResponse.text();
  assert.match(thirdPageHtml, /From Islam to Christ v0\.2\.29: A Translation Button, a Deeper Reader, and an Honest Release/);
  assert.match(thirdPageHtml, /href="\/blog\/islamic-dilemma-0-1-1-test-4-github-updater"/);

  const fourthPageResponse = await render("/blog/page/4");
  assert.equal(fourthPageResponse.status, 200);
  const fourthPageHtml = await fourthPageResponse.text();
  assert.match(fourthPageHtml, /ChainBreaker 0\.0\.1: Break the Chains\. Build the Man\./);
  assert.match(fourthPageHtml, /src="\/projects\/chainbreaker-blog-banner\.png"/);
  assert.match(fourthPageHtml, /src="\/projects\/work-day-with-god-card-banner\.png"/);
  assert.match(fourthPageHtml, /src="\/projects\/fierolink-gt-banner\.png"/);

  const laterPageResponse = await render("/blog/page/5");
  assert.equal(laterPageResponse.status, 200);
  const laterPageHtml = await laterPageResponse.text();
  assert.doesNotMatch(laterPageHtml, /src="\/projects\/project-database\.png"/);
});

test("uses the Work Day with God banner for origin story entry 07", async () => {
  const response = await render("/blog/work-day-with-god-before-the-website");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /class="article-cover" src="\/projects\/work-day-with-god\.png"/);
  assert.doesNotMatch(html, /article-cover[^>]+work-day-with-god-featured\.png/);
  assert.match(globalStyles, /\.article-cover\[src\$="work-day-with-god\.png"\]\{aspect-ratio:auto;height:auto;object-fit:contain/);
});

test("renders the complete Work Day with God product page", async () => {
  const response = await render("/projects/work-day-with-god");
  assert.equal(response.status, 200);
  const html = await response.text();
  assertSharedMobileNavigation(html);
  assertProjectShareMetadata(html);
  assert.match(html, /property="og:image" content="http:\/\/localhost:3000\/projects\/work-day-with-god-card-banner\.png"/i);
  assert.match(html, /name="twitter:image" content="http:\/\/localhost:3000\/projects\/work-day-with-god-card-banner\.png"/i);
  assert.doesNotMatch(html, /property="og:image" content="http:\/\/localhost:3000\/og\.png"/i);
  assert.match(html, /<title>Work Day with God — Offline Christian Devotional App \| Majestic Creations<\/title>/i);
  assert.match(html, /rel="canonical" href="http:\/\/localhost:3000\/projects\/work-day-with-god\/"/i);
  assert.match(html, /type="application\/ld\+json"/);
  assert.match(html, /"@type":"SoftwareApplication"/);
  assert.match(html, /"operatingSystem":"Windows 10 or newer; Android 7\.0 or newer; Linux x64 testing preview"/);
  assert.match(html, /"price":"0","priceCurrency":"CAD"/);
  assert.match(html, /Your devotional life is not a dataset/);
  assert.match(html, /Work Day with God platform availability/);
  assert.match(html, /Windows x64/);
  assert.match(html, /Android 7\.0\+/);
  assert.match(html, /Linux x64/);
  assert.match(html, /iOS 15\+/);
  assert.match(html, /Work-Day-with-God-Setup-1\.4\.9\.exe/);
  assert.match(html, /Work-Day-with-God-Android-1\.0\.4\.apk/);
  assert.match(html, /aria-label="Quick download options"/);
  assert.match(html, /class="platform-download" href="https:\/\/github\.com\/mcographics\/WorkDaywithGod\/releases\/download\/v1\.4\.9\/Work-Day-with-God-Setup-1\.4\.9\.exe">Download EXE/);
  assert.match(html, /class="platform-download" href="https:\/\/github\.com\/mcographics\/WorkDaywithGod\/releases\/download\/android-v1\.0\.4\/Work-Day-with-God-Android-1\.0\.4\.apk">Download APK/);
  assert.match(html, /class="platform-download" href="#linux-downloads">Choose package/);
  assert.match(html, /id="linux-downloads"/);
  assert.match(html, /Work-Day-with-God-Android-1\.0\.4\.apk\.sha256/);
  assert.match(html, /Work-Day-with-God-1\.4\.4-linux-x86_64\.AppImage/);
  assert.match(html, /data-dark-src="\/projects\/work-day-with-god-slides\/viewingmode\/darkmode\/01-todays-devotional\.png"/);
  assert.match(html, /data-light-src="\/projects\/work-day-with-god-slides\/viewingmode\/lightmode\/01-todays-devotional\.png"/);
  assert.match(html, /href="\.\.\/\.\.\/blog\/work-day-with-god-before-the-website\//);
});

test("uses the Public Nuisance banner for its journal and project connection", async () => {
  const articleResponse = await render("/blog/public-nuisance-v1-1-1");
  assert.equal(articleResponse.status, 200);
  const articleHtml = await articleResponse.text();
  assert.match(articleHtml, /<title>Public Nuisance v1\.1\.1: Real Headlines, Questionable Commentary \| Majestic Creations<\/title>/i);
  assert.match(articleHtml, /class="article-cover" src="\/projects\/public-nuisance-banner\.png"/);
  assert.match(articleHtml, /href="https:\/\/github\.com\/mcographics\/REALLIFENEWS--GTA-STYLED-\/releases\/tag\/v1\.1\.1"/);
  assert.match(globalStyles, /\.article-cover\[src\$="public-nuisance-banner\.png"\]\{aspect-ratio:auto;height:auto;object-fit:contain/);

  const projectResponse = await render("/projects/public-nuisance");
  assert.equal(projectResponse.status, 200);
  const projectHtml = await projectResponse.text();
  assert.match(projectHtml, /href="\/blog\/public-nuisance-v1-1-1\/">Read the project journal/);
  assert.match(projectHtml, /src="\/projects\/public-nuisance-banner\.png"/);
});

test("uses the supplied ChainBreaker banner for its journal", async () => {
  const articleResponse = await render("/blog/chainbreaker-android-mvp");
  assert.equal(articleResponse.status, 200);
  const articleHtml = await articleResponse.text();
  assert.match(articleHtml, /<title>ChainBreaker 0\.0\.1: Break the Chains\. Build the Man\. \| Majestic Creations<\/title>/i);
  assert.match(articleHtml, /class="article-cover" src="\/projects\/chainbreaker-blog-banner\.png"/);
  assert.match(articleHtml, /href="discord:\/\/-\/channels\/1533387552092848248\/1551352284305297459"/);
  assert.match(globalStyles, /\.article-cover\[src\$="chainbreaker-blog-banner\.png"\]\{aspect-ratio:auto;height:auto;object-fit:contain/);
});

test("uses a wide 16:9 cover frame for the new project pages", async () => {
  assert.match(globalStyles, /\.generic-product \.product-cover\{width:min\(560px,100%\)\}/);
  assert.match(globalStyles, /\.generic-product \.product-cover img,\.generic-product \.product-cover>\.generated-visual\{aspect-ratio:16\/9;object-fit:contain\}/);
});

test("renders the complete Words of Yeshua product page", async () => {
  const response = await render("/projects/words-of-yeshua");
  assert.equal(response.status, 200);
  const html = await response.text();
  assertSharedMobileNavigation(html);
  assertProjectShareMetadata(html);
  assert.match(html, /property="og:image" content="http:\/\/localhost:3000\/projects\/words-of-yeshua-android--banner\.png"/i);
  assert.match(html, /name="twitter:image" content="http:\/\/localhost:3000\/projects\/words-of-yeshua-android--banner\.png"/i);
  assert.doesNotMatch(html, /property="og:image" content="http:\/\/localhost:3000\/og\.png"/i);
  assert.match(html, /<title>Words of Yeshua — Christ-Centred Scripture Study App \| Majestic Creations<\/title>/i);
  assert.match(html, /rel="canonical" href="http:\/\/localhost:3000\/projects\/words-of-yeshua\/"/i);
  assert.match(html, /"@type":"SoftwareApplication"/);
  assert.match(html, /"softwareVersion":"0\.5\.5 \(Windows\), 0\.1\.2 \(Android\)"/);
  assert.match(html, /Words of Yeshua platform availability/);
  assert.match(html, /Words-of-Yeshua-Setup-0\.5\.5\.exe/);
  assert.match(html, /Words-of-Yeshua-Android-0\.1\.2\.apk/);
  assert.match(html, /Words-of-Yeshua-Android-0\.1\.2\.apk\.sha256/);
  assert.match(html, /Android 7\.0\+/);
  assert.match(html, /src="\/projects\/words-of-yeshua-android--banner\.png"/);
  assert.match(html, /src="\/projects\/words-of-yeshua-android-home\.png"/);
  assert.match(html, /src="\/projects\/words-of-yeshua-android-home-scroll-02\.png"/);
  assert.match(html, /src="\/projects\/words-of-yeshua-android-explore-scroll-01\.png"/);
  assert.match(html, /src="\/projects\/words-of-yeshua-android-settings\.png"/);
  assert.match(html, /aria-label="Words of Yeshua screenshot gallery"/);
  assert.match(html, /viewingmode\/lightmode\/words_of_yeshua_08_cropped\.png/);
  assert.match(html, /href="\/blog\/words-of-yeshua-android-v0-1-2"/);
});

test("renders a full project page for every formerly card-only project", async () => {
  const projects = [
    ["the-islamic-dilemma", "The Islamic Dilemma", "islamic-dilemma-banner.png"], ["unified-ai-studio", "Unified AI Studio", "unified-ai-studio-logo.png"], ["fierolink-gt", "FieroLink GT", "fierolink-gt.png"], ["creative-whiteboard", "Creative Whiteboard", "creative-whiteboard.png"],
    ["comic-organizer", "Comic Organizer", "comic-organizer.png"], ["dossier-builder", "Dossier Builder", "dossier-builder.png"], ["truth-news", "Truth News", "truth-news.png"], ["netrunner-launcher", "Netrunner-Launcher", "netrunner-launcher-banner-v1.png"],
    ["bridgeforge", "BridgeForge", "bridgeforge.png"], ["grace-seek", "Grace Seek", "grace-seek.png"], ["space-eye", "Space Eye", "space-eye.png"],
    ["workspaces", "WorkSpaces", "workspaces.png"], ["gamingbible", "GamingBible", "gamingbible.png"], ["character-profile-maker", "Character Profile Maker", "character-profile-maker.png"], ["photonest", "PhotoNest", "banner.png"],
  ];
  for (const [slug, title, image] of projects) {
    const response = await render(`/projects/${slug}`);
    assert.equal(response.status, 200, slug);
    const html = await response.text();
    assertSharedMobileNavigation(html);
    assert.match(html, new RegExp(`<title>${title.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&")} \\| Majestic Creations<\\/title>`, "i"));
    assert.ok(html.includes(`<meta property="og:image" content="http://localhost:3000/projects/${image}"`), `${slug} should use its card artwork for og:image`);
    assert.ok(html.includes(`<meta name="twitter:image" content="http://localhost:3000/projects/${image}"`), `${slug} should use its card artwork for twitter:image`);
    assert.doesNotMatch(html, /property="og:image" content="http:\/\/localhost:3000\/og\.png"/i);
    assert.match(html, /class="product-page generic-product"/);
    assert.match(html, /class="product-back"/);
    assert.match(html, /href="\.\.\/\.\.\/#work"/);
    assert.match(html, /A clear place for the idea to take shape\./);
    assert.match(html, /class="product-feature-grid"/);
    assert.match(html, /class="product-related"/);
  }
});

test("renders the dedicated Tanya OS experience with current capabilities and working section targets", async () => {
  const response = await render("/projects/tanyaos");
  assert.equal(response.status, 200);
  const html = await response.text();
  assertSharedMobileNavigation(html);
  assert.match(html, /<title>Tanya OS — A Digital Sentient AI \| Majestic Creations<\/title>/);
  assert.match(html, /<h1 id="tanya-title">A Digital<br\s*\/?><em>Sentient AI\.<\/em><\/h1>/);
  assert.match(html, /rel="canonical" href="http:\/\/localhost:3000\/projects\/tanyaos\/"/);
  assert.match(html, /property="og:image" content="http:\/\/localhost:3000\/projects\/tanyaos-identity-2026.png"/);
  assert.match(html, /name="twitter:image" content="http:\/\/localhost:3000\/projects\/tanyaos-identity-2026.png"/);
  assert.match(html, /src="\/projects\/tanyaos-identity-2026.png"/);
  assert.match(html, /data-dark-src="\/projects\/tanyaos-identity-2026\.png"/);
  assert.match(html, /data-light-src="\/projects\/tanyaos-identity-2026_light\.png"/);
  assert.match(html, /Concept artwork/);
  const tanyaFooter = html.match(/<footer class="site-footer"[^>]*>[\s\S]*?<\/footer>/)?.[0] ?? "";
  assert.match(tanyaFooter, /aria-label="Majestic Creations home"/);
  assert.match(tanyaFooter, /<a href="\/contact\/">Contact Us<\/a>/);
  assert.match(tanyaFooter, /<a href="\/privacy\/">Privacy<\/a>/);
  assert.match(html, /sentience remains an open research question/i);
  assert.match(html, /The local prototype supports connected conversation, local speech recognition, and local neural-speech paths/);
  assert.match(html, /source repository is private/);
  assert.match(html, /href="mailto:majesticcreationsottawa@outlook.com\?subject=Tanya%20OS%20project%20inquiry"/);
  assert.doesNotMatch(html, /href="https:\/\/github.com\/mcographics\/TanyaOS/);
  assert.doesNotMatch(html, /src="\/projects\/tanya-os.png"|Gemini 2\.5|Download Tanya/);
  const explorer = html.slice(html.indexOf('class="tanya-explorer"'), html.indexOf('class="tanya-principles"'));
  assert.equal((explorer.match(/aria-controls="tanya-faculty-detail"/g) ?? []).length, 5);
  assert.equal((explorer.match(/aria-pressed="true"/g) ?? []).length, 1);
  assert.match(explorer, /id="tanya-faculty-detail" aria-live="polite"/);
  assert.equal((html.match(/<details>/g) ?? []).length, 4);
  const targets = [...html.matchAll(/href="#(tanya-[^"]+)"/g)].map((match) => match[1]);
  assert.ok(targets.length >= 6);
  for (const target of targets) assert.ok(html.includes(`id="${target}"`), `Tanya section target ${target} exists`);
  assert.match(tanyaStyles, /@media\(max-width:760px\)\{\.tanya-page\{padding-top:70px\}/);
  assert.match(tanyaStyles, /\.tanya-hero\{grid-template-columns:1fr;min-height:0/);
  assert.match(tanyaStyles, /\.tanya-hero-art\{width:calc\(100% \+ 12vw\);margin:0 -6vw;min-height:260px;height:min\(440px,115vw\)/);
  assert.match(tanyaStyles, /\.tanya-hero-art img\{display:block;width:100%;height:100%;object-position:74% center/);
});

test("renders the Bible Recorder & Note Taker release page and captured workflow", async () => {
  const response = await render("/projects/bible-recorder-note-taker");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<title>Bible Recorder &amp; Note Taker \| Majestic Creations<\/title>/i);
  assert.match(html, /property="og:image" content="http:\/\/localhost:3000\/projects\/bible-recorder-banner\.png"/i);
  assert.match(html, /Bible Recorder &amp; Note Taker 1\.0\.2 is available/);
  assert.match(html, /href="https:\/\/github\.com\/mcographics\/Bible-Recorder-Note-Taker\/releases\/download\/v1\.0\.2\/Bible-Recorder-Note-Taker-1\.0\.2\.apk"/);
  for (const name of ["01-recording", "02-bible-reader", "03-notes", "04-search"]) {
    assert.match(html, new RegExp(`/projects/bible-recorder-note-taker-screens/${name}\\.png`));
  }
  assert.match(html, /href="\/blog\/bible-recorder-note-taker-1-0-0\//);
  assert.match(html, /no sample study or fake notes are seeded/i);
});

test("labels Netrunner-Launcher as Kenneth's customized upstream fork", async () => {
  const response = await render("/projects/netrunner-launcher");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<title>Netrunner-Launcher \| Majestic Creations<\/title>/i);
  assert.match(html, /Kenneth Salmon[^<]*customized Re:TUI Android launcher/i);
  assert.match(html, /Francesco Andreuzzi[^<]*original T-UI Console Launcher/i);
  assert.match(html, /href="https:\/\/github\.com\/mcographics\/Netrunner-Launcher"/);
  assert.match(html, /href="https:\/\/github\.com\/DvilSpawn\/Re-TUI"/);
  assert.match(html, /Original developer repository/);
  assert.match(html, /src="\/projects\/netrunner-launcher-banner-v1\.png"/);
  assert.match(html, /alt="Red and black Netrunner-Launcher cyberpunk terminal banner"/);

  const redirect = await readFile(new URL("../public/projects/re-tui/index.html", import.meta.url), "utf8");
  assert.match(redirect, /url=\/projects\/netrunner-launcher\//);
  assert.match(redirect, /rel="canonical" href="https:\/\/majesticcreations\.org\/projects\/netrunner-launcher\/"/);

  const banner = await readFile(new URL("../public/projects/netrunner-launcher-banner-v1.png", import.meta.url));
  assert.equal(createHash("sha256").update(banner).digest("hex"), "9b8166f0d79857935979b3b4ad273088a22c3328199b273591e792402291f053");
  assert.match(globalStyles, /data-project-title="Netrunner-Launcher"[^}]*background:#050000/);
  assert.match(globalStyles, /data-project-title="Netrunner-Launcher"[^}]*object-fit:contain;object-position:center/);
});

test("keeps FieroLink GT behind request-required special access", async () => {
  const response = await render("/projects/fierolink-gt");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<title>FieroLink GT \| Majestic Creations<\/title>/i);
  assert.match(html, /src="\/projects\/fierolink-gt-banner\.png"/);
  assert.match(html, /Request required/);
  assert.match(html, /Tags:[\s\S]{0,100}Experiments/);
  assert.match(html, /href="mailto:majesticcreationsottawa@outlook\.com\?subject=FieroLink%20GT%20access%20request"/);
  assert.match(html, />Read first/);
  assert.match(html, /Special access only: a request is required before access can be granted\./);
  assert.match(html, /Experimental vehicle access/);
  assert.match(html, /READ FIRST/);
  assert.match(html, /What is ready today\?/);
  assert.match(html, /Continue with Request/);
  assert.match(html, /No real Fiero vehicle test has been completed/);
  assert.match(html, /Send an inquiry through Contact Us/);
  assert.match(html, /Windows COM-port and adapter discovery/);
  assert.doesNotMatch(html, /<p>A local-first Windows vehicle intelligence platform[^<]*<\/p>[^]*<p>A local-first Windows vehicle intelligence platform/);
  assert.doesNotMatch(html, /GitHub repository/);
  assert.doesNotMatch(html, /href="https:\/\/github\.com\/mcographics\/FieroLink/);
});

test("renders the captured Islamic Dilemma app screenshots", async () => {
  const response = await render("/projects/the-islamic-dilemma");
  const html = await response.text();
  assert.match(html, /New release · follow the evidence\./);
  assert.match(html, /Focused Qur’anic passages, Bible translations, and contextual notes/);
  assert.match(html, /The Sharia archive connects topics and hadith to named source records/);
  assert.match(html, /Islamic-Dilemma-0\.2\.3\.apk/);
  assert.match(html, /Research surfaces captured from the Android build/);
  assert.match(html, /aria-labelledby="project-screenshots-heading"/);
  for (const name of ["01-home", "02-dilemmas", "03-compare", "04-evidence"]) {
    assert.match(html, new RegExp(`/projects/islamic-dilemma-screens/${name}\\.png`));
  }
});

test("renders the fresh ChainBreaker 0.0.4 app screenshots", async () => {
  const response = await render("/projects/chainbreaker");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /ChainBreaker 0\.0\.4 running on a connected Samsung phone/);
  for (const name of ["01-onboarding", "02-home", "03-word", "04-brotherhood", "05-build", "06-my-journey", "07-brotherhood-article", "08-battle", "09-battle-detail", "10-settings"]) {
    assert.match(html, new RegExp(`/projects/chainbreaker-screens-v0\\.0\\.4/${name}\\.png`));
  }
  assert.match(html, /ChainBreaker-0\.0\.4\.apk/);
});

test("keeps the Islamic Dilemma screenshot gallery readable on mobile", () => {
  assert.match(globalStyles, /@media\(max-width:760px\)\{\.project-screenshot-grid\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\);gap:12px;margin-top:38px\}/);
  assert.match(globalStyles, /@media\(max-width:460px\)\{\.project-screenshot-grid\{grid-template-columns:1fr\}\}/);
});

test("keeps the site-wide secondary pages readable on mobile", () => {
  assert.match(globalStyles, /body\{[^}]*overflow-x:hidden/);
  assert.match(globalStyles, /main\{overflow:visible\}/);
  assert.match(globalStyles, /\.journal-hero h1\{font-size:clamp\(52px,15\.5vw,82px\)/);
  assert.match(globalStyles, /\.community-hero h1\{font-size:clamp\(52px,15\.5vw,82px\)/);
  assert.match(globalStyles, /\.about-intro h1\{font-size:clamp\(52px,15\.5vw,82px\)/);
  assert.match(globalStyles, /\.article-body h2\{font-size:31px\}/);
});

test("hardens the shared mobile layout for touch screens", () => {
  assert.match(globalStyles, /@media\(max-width:760px\)\{\s*html\{scroll-padding-top:70px;-webkit-text-size-adjust:100%\}/);
  assert.match(globalStyles, /\.site-header \.mobile-nav-panel\{max-height:calc\(100svh - 70px\);overflow-y:auto/);
  assert.match(globalStyles, /\.project-heading\{flex-direction:column;gap:14px\}/);
  assert.match(globalStyles, /\.product-gallery-thumbnails button\{min-height:82px\}/);
  assert.match(globalStyles, /@media\(max-width:560px\)\{\s*\.contact-form-row\{grid-template-columns:1fr\}/);
});

test("gives banner visuals consistent rounded edges", () => {
  assert.match(globalStyles, /\.project-media,\.hero-feature,\.featured-post img,\.post-card>img,\.article-cover,\.product-cover,\.product-related>img\{border-radius:18px\}/);
  assert.match(globalStyles, /\.product-cover img\{border-radius:12px\}/);
});

test("renders every new project journal article", async () => {
  const articles = [
    ["forgemcp-inspecting-a-1001-node-blueprint", "ForgeMCP: Inspecting a 1,001-Node Blueprint"],
    ["from-islam-to-christ-v0-2-0", "From Islam to Christ v0.2.0: A More Private First Step"],
    ["from-darkness-to-light-first-build", "From Islam to Christ: A Private Bible Explorer Takes Shape"],
    ["portfolio-accessibility-and-app-categories", "A More Accessible Portfolio: New Display Controls and Clearer App Categories"],
    ["creative-whiteboard-alpha", "Creative Whiteboard v0.1.0 Alpha: Making Ideas Spatial"],
    ["dossier-builder-local-first-workspace", "Dossier Builder: Professional Documents Without Giving Up Control"],
    ["photonest-private-photo-library", "PhotoNest: A Photo Library Taking Shape"],
    ["unified-ai-studio-v1", "Unified AI Studio v1.0.0: One Home for Creative AI Tools"],
    ["words-of-yeshua-v0-5-2", "Words of Yeshua v0.5.2: Reading His Words in Context"],
    ["work-day-with-god-before-the-website", "Work Day with God: The App That Came Before the Website"],
    ["fierolink-gt-vehicle-intelligence", "FieroLink GT: Building a Vehicle Intelligence Workspace for the Pontiac Fiero"],
    ["words-of-yeshua-android-v0-1-0", "Words of Yeshua Android v0.1.0: A Phone-First Way to Read His Words"],
    ["words-of-yeshua-android-v0-1-2", "Words of Yeshua Android v0.1.2: A Production-Signed Update Path"],
    ["bible-recorder-note-taker-1-0-0", "Bible Recorder &amp; Note Taker 1.0.0: Record What Matters, Keep the Moment"],
  ];

  for (const [slug, title] of articles) {
    const response = await render(`/blog/${slug}`);
    assert.equal(response.status, 200, slug);
    const html = await response.text();
    assertSharedMobileNavigation(html);
    assert.match(html, new RegExp(`<title>${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\| Majestic Creations<\\/title>`, "i"));
    assert.match(html, /property="og:type" content="article"/i);
    assert.match(html, /"@type":"Article"/i);
    assert.match(html, /Continue the conversation/);
    assert.match(html, /href="discord:\/\/-\/channels\/1533387552092848248\//);
    assert.doesNotMatch(html, /majesticcreations\.org\/discussions/);
  }
});

test("renders generated category and tag archives", async () => {
  const categoryResponse = await render("/blog/category/studio-journal");
  assert.equal(categoryResponse.status, 200);
  const categoryHtml = await categoryResponse.text();
  assertSharedMobileNavigation(categoryHtml);
  assert.match(categoryHtml, /<title>Studio Journal \| Majestic Creations Blog<\/title>/i);
  assert.match(categoryHtml, /rel="canonical" href="http:\/\/localhost:3000\/blog\/category\/studio-journal\/"/i);
  assert.match(categoryHtml, /Welcome to the Majestic Creations Journal/);

  const tagResponse = await render("/blog/tag/creative-technology");
  assert.equal(tagResponse.status, 200);
  const tagHtml = await tagResponse.text();
  assertSharedMobileNavigation(tagHtml);
  assert.match(tagHtml, /<title>Creative Technology topic \| Majestic Creations Blog<\/title>/i);
  assert.match(tagHtml, /rel="canonical" href="http:\/\/localhost:3000\/blog\/tag\/creative-technology\/"/i);
  assert.match(tagHtml, /Welcome to the Majestic Creations Journal/);
});

test("generates blog discovery files", async () => {
  const generated = JSON.parse(await readFile(new URL("../app/blog/generated-posts.json", import.meta.url), "utf8"));
  assert.equal(generated.posts.length, 46);
  const postsBySlug = new Map(generated.posts.map((post) => [post.slug, post]));
  assert.deepEqual([...postsBySlug.keys()].sort(), [
    "bible-recorder-note-taker-1-0-0",
    "chainbreaker-android-mvp",
    "creative-whiteboard-alpha",
    "dossier-builder-local-first-workspace",
    "featured-release-orbit-artwork-update",
    "fierolink-gt-vehicle-intelligence",
    "forgemcp-a-careful-bridge-between-creative-tools",
    "forgemcp-codex-blender-skills-2026-10-29",
    "forgemcp-hand-rigging-skinning-animation-2026-10-30",
    "forgemcp-inspecting-a-1001-node-blueprint",
    "from-darkness-to-light-first-build",
    "from-islam-to-christ-v0-2-0",
    "from-islam-to-christ-v0-2-28-build",
    "from-islam-to-christ-v0-2-29-translation-and-release",
    "islamic-dilemma-0-1-1-test-4-github-updater",
    "jasperprism-render-transform-realize-light",
    "journey-with-jesus-creative-collaboration",
    "netrunner-launcher-build-410",
    "netrunner-launcher-matrix-dashboard-refinements",
    "photonest-private-photo-library",
    "photonest-video-editor-development",
    "portfolio-accessibility-and-app-categories",
    "public-nuisance-v1-1-1",
    "responsive-verse-card-design",
    "site-maintenance-update-about-background-2026-10-31",
    "site-maintenance-update-august-2026",
    "site-maintenance-update-navigation-ticker-2026-10-31",
    "site-maintenance-update-october-2026",
    "smart-app-control-work-day-with-god",
    "tanyaos-brain-memory-neural-field-2026-09-28",
    "tanyaos-braincog-fork-integration-2026-10-01",
    "tanyaos-examiner-structured-cognitive-evaluation-2026-10-05",
    "tanyaos-holographic-desktop-and-causal-scenarios-2026-10-02",
    "tanyaos-local-desktop-progress-2026-10-01",
    "tanyaos-original-cognitive-engine-2026-10-01",
    "tanyaos-universal-interaction-milestone-2026-09-24",
    "unified-ai-studio-v1",
    "welcome-to-majestic-creations",
    "words-of-yeshua-android-v0-1-0",
    "words-of-yeshua-android-v0-1-2",
    "words-of-yeshua-v0-5-2",
    "work-day-with-god-1-4-9-android-1-0-3-update",
    "work-day-with-god-before-the-website",
    "work-day-with-god-linux-1-4-4-preview",
    "work-day-with-god-windows-1-4-4-display-scaling",
    "work-day-with-god-windows-linux-installation",
  ]);
  assert.match(postsBySlug.get("welcome-to-majestic-creations").contentHtml, /<h2>What you will find here<\/h2>/);
  assert.deepEqual(postsBySlug.get("welcome-to-majestic-creations").tags, ["Majestic Creations", "Creative Technology", "Building in Public"]);
  assert.match(postsBySlug.get("work-day-with-god-before-the-website").contentHtml, /<h2>A devotional for the whole year<\/h2>/);
  assert.match(postsBySlug.get("portfolio-accessibility-and-app-categories").contentHtml, /<h2>Accessibility preferences across the site<\/h2>/);
  assert.match(postsBySlug.get("tanyaos-universal-interaction-milestone-2026-09-24").contentHtml, /<h2>From buttons to a shared action language<\/h2>/);
  assert.match(postsBySlug.get("fierolink-gt-vehicle-intelligence").contentHtml, /<h2>A modern diagnostic layer for an older car<\/h2>/);
  assert.match(postsBySlug.get("photonest-private-photo-library").contentHtml, /<h2>Start with the folder that already exists<\/h2>/);
  assert.equal(postsBySlug.get("photonest-private-photo-library").coverImage, "/projects/banner.png");
  assert.equal(postsBySlug.get("photonest-private-photo-library").bannerImage, "/projects/banner.png");
  assert.match(postsBySlug.get("photonest-video-editor-development").contentHtml, /<h2>One PhotoNest workspace, different creative modes<\/h2>/);
  assert.match(postsBySlug.get("photonest-video-editor-development").contentHtml, /<h2>Imported video belongs to the project, not automatically to Photos<\/h2>/);
  assert.equal(postsBySlug.get("photonest-video-editor-development").coverImage, "/projects/banner.png");
  assert.match(postsBySlug.get("work-day-with-god-1-4-9-android-1-0-3-update").contentHtml, /<h2>Android now has its own update channel<\/h2>/);
  assert.match(postsBySlug.get("words-of-yeshua-android-v0-1-0").contentHtml, /<h2>A phone-first reader, not a shrunken desktop window<\/h2>/);
  assert.match(postsBySlug.get("words-of-yeshua-android-v0-1-0").contentHtml, /src="\/projects\/words-of-yeshua-android-home\.png"/);
  assert.match(postsBySlug.get("words-of-yeshua-android-v0-1-0").contentHtml, /src="\/projects\/words-of-yeshua-android-settings-scroll-02\.png"/);
  assert.equal(postsBySlug.get("words-of-yeshua-android-v0-1-0").coverImage, "/projects/words-of-yeshua-android--banner.png");
  assert.equal(postsBySlug.get("words-of-yeshua-android-v0-1-0").bannerImage, "/projects/words-of-yeshua-android--banner.png");
  assert.equal(postsBySlug.get("words-of-yeshua-android-v0-1-2").coverImage, "/projects/words-of-yeshua-android--banner.png");
  assert.equal(postsBySlug.get("words-of-yeshua-android-v0-1-2").bannerImage, "/projects/words-of-yeshua-android--banner.png");
  assert.equal(postsBySlug.get("words-of-yeshua-v0-5-2").coverImage, "/projects/words-of-yeshua-android--banner.png");
  assert.equal(postsBySlug.get("words-of-yeshua-v0-5-2").bannerImage, "/projects/words-of-yeshua-android--banner.png");
  assert.match(postsBySlug.get("words-of-yeshua-android-v0-1-2").contentHtml, /<h2>What the corrective path exposed<\/h2>/);
  assert.deepEqual(postsBySlug.get("portfolio-accessibility-and-app-categories").tags, ["Majestic Creations", "Accessibility", "App Development", "Website Updates"]);
  assert.equal(postsBySlug.get("from-darkness-to-light-first-build").coverImage, "/projects/from-islam-to-christ-banner.png");
  assert.equal(postsBySlug.get("from-darkness-to-light-first-build").bannerImage, "/projects/from-islam-to-christ-banner.png");
  assert.match(postsBySlug.get("from-darkness-to-light-first-build").contentHtml, /<h2>One renderer, two ways to read<\/h2>/);
  assert.equal(postsBySlug.get("from-islam-to-christ-v0-2-0").coverImage, "/projects/from-islam-to-christ-banner.png");
  assert.equal(postsBySlug.get("from-islam-to-christ-v0-2-0").bannerImage, "/projects/from-islam-to-christ-banner.png");
  assert.match(postsBySlug.get("from-islam-to-christ-v0-2-0").contentHtml, /<h2>A local privacy step<\/h2>/);
  assert.match(postsBySlug.get("from-islam-to-christ-v0-2-28-build").contentHtml, /<h2>Two platform packages were built<\/h2>/);
  assert.match(postsBySlug.get("from-islam-to-christ-v0-2-28-build").contentHtml, /From-Islam-to-Christ-0\.2\.28-x64\.exe/);
  assert.match(postsBySlug.get("from-islam-to-christ-v0-2-29-translation-and-release").contentHtml, /<h2>A translation control that explains itself<\/h2>/);
  assert.match(postsBySlug.get("from-islam-to-christ-v0-2-29-translation-and-release").contentHtml, /\/blog\/page\/2\//);

  const rss = await readFile(new URL("../public/rss.xml", import.meta.url), "utf8");
  assert.match(rss, /<rss version="2\.0">/);
  assert.match(rss, /https:\/\/majesticcreations\.org\/blog\/welcome-to-majestic-creations\//);
  assert.match(rss, /https:\/\/majesticcreations\.org\/blog\/work-day-with-god-before-the-website\//);
  assert.doesNotMatch(rss, /https:\/\/majesticcreations\.org\/blog\/project-database-v0-1-0\//);
  assert.match(rss, /https:\/\/majesticcreations\.org\/blog\/portfolio-accessibility-and-app-categories\//);
  assert.match(rss, /https:\/\/majesticcreations\.org\/blog\/fierolink-gt-vehicle-intelligence\//);
  assert.match(rss, /https:\/\/majesticcreations\.org\/blog\/photonest-private-photo-library\//);
  assert.match(rss, /https:\/\/majesticcreations\.org\/blog\/from-darkness-to-light-first-build\//);
  assert.match(rss, /https:\/\/majesticcreations\.org\/blog\/from-islam-to-christ-v0-2-0\//);

  const sitemap = await readFile(new URL("../public/sitemap.xml", import.meta.url), "utf8");
  assert.doesNotMatch(sitemap, /https:\/\/majesticcreations\.org\/(?:projects\/project-database|blog\/project-database-v0-1-0|blog\/tag\/project-database)\//);
  assert.match(sitemap, /https:\/\/majesticcreations\.org\/blog\/category\/studio-journal\//);
  assert.match(sitemap, /https:\/\/majesticcreations\.org\/blog\/category\/faith-and-technology\//);
  assert.match(sitemap, /https:\/\/majesticcreations\.org\/blog\/tag\/creative-technology\//);
  assert.match(sitemap, /https:\/\/majesticcreations\.org\/blog\/work-day-with-god-before-the-website\//);
  assert.match(sitemap, /https:\/\/majesticcreations\.org\/blog\/photonest-private-photo-library\//);
  assert.match(sitemap, /https:\/\/majesticcreations\.org\/projects\/work-day-with-god\//);
  assert.match(sitemap, /https:\/\/majesticcreations\.org\/projects\/fierolink-gt\//);
  assert.match(sitemap, /https:\/\/majesticcreations\.org\/projects\/jasperprism\//);
  assert.match(sitemap, /https:\/\/majesticcreations\.org\/blog\/fierolink-gt-vehicle-intelligence\//);
  assert.match(sitemap, /https:\/\/majesticcreations\.org\/blog\/portfolio-accessibility-and-app-categories\//);
  assert.match(sitemap, /https:\/\/majesticcreations\.org\/blog\/from-darkness-to-light-first-build\//);
  assert.match(sitemap, /https:\/\/majesticcreations\.org\/blog\/from-islam-to-christ-v0-2-0\//);
  assert.match(sitemap, /https:\/\/majesticcreations\.org\/blog\/from-islam-to-christ-v0-2-29-translation-and-release\//);
  assert.match(sitemap, /https:\/\/majesticcreations\.org\/blog\/page\/2\//);
  assert.match(sitemap, /https:\/\/majesticcreations\.org\/projects\/from-darkness-to-light\//);

  const robots = await readFile(new URL("../public/robots.txt", import.meta.url), "utf8");
  assert.match(robots, /Sitemap: https:\/\/majesticcreations\.org\/sitemap\.xml/);
});

test("renders the community gateway", async () => {
  const response = await render("/community");
  assert.equal(response.status, 200);
  const html = await response.text();
  assertSharedMobileNavigation(html);
  assert.match(html, /<title>Community \| Majestic Creations<\/title>/i);
  assert.match(html, /Create\./);
  assert.match(html, /Connect\. Build Together\./);
  assert.match(html, /Announcements/);
  assert.match(html, /General Community/);
  assert.match(html, /Feedback/);
  assert.match(html, /Support/);
  assert.match(html, /Bug Reports/);
  assert.match(html, /Load Discord preview/);
  assert.doesNotMatch(html, /<iframe[^>]+discord\.com\/widget/);
  assert.match(html, /href="discord:\/\/discord\.gg\/ZCrytJXEFC"/);
  assert.doesNotMatch(html, /GitHub Discussions/);
});

test("publishes the October TanyaOS desktop progress report", async () => {
  const response = await render("/blog/tanyaos-local-desktop-progress-2026-10-01");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /A Memory Archive, a Responsive Core/);
  assert.match(html, /10,000 simulated LIF units/);
  assert.match(html, /14 controls missing governance metadata/);
  assert.match(html, /no public installer announced/);
});

test("publishes the TanyaOS maintained BrainCog fork integration update", async () => {
  const response = await render("/blog/tanyaos-braincog-fork-integration-2026-10-01");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /One Maintained Integration, One Tested Runtime/);
  assert.match(html, /github\.com\/mcographics\/Brain-Cog-TanyaOS/);
  assert.match(html, /GPLv3/);
  assert.match(html, /16 BrainCog HTTP\/runtime regression/);
  assert.match(html, /No new signed installer or production OTA/);
});

test("publishes the original TanyaOS cognitive engine with explicit remaining gates", async () => {
  const response = await render("/blog/tanyaos-original-cognitive-engine-2026-10-01");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Building an Original Cognitive Engine/);
  assert.match(html, /90 tests/);
  assert.match(html, /GPU\s*execution is not implemented/);
  assert.match(html, /ORIGINAL_COGNITION_10K_IMPLEMENTATION\.md/);
  assert.match(html, /not erase the provenance/);
});


test("publishes the October 2 holographic desktop update with evidence boundaries", async () => {
  const response = await render("/blog/tanyaos-holographic-desktop-and-causal-scenarios-2026-10-02");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /A Holographic Desktop, Aero Glass, and Inspectable What-If Reasoning/);
  assert.match(html, /isolated component render/);
  assert.match(html, /coming-soon placeholder/);
  assert.match(html, /54 tests/);
  assert.match(html, /17 Electron runtime tests/);
  assert.match(html, /explicit hypothetical status/);
  assert.match(html, /tanyaos-halo-aero-preview-2026-10-02\.png/);
});

test("publishes the TanyaOS Examiner update with evaluation limits", async () => {
  const response = await render("/blog/tanyaos-examiner-structured-cognitive-evaluation-2026-10-05");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /TanyaOS Examiner: A Structured, Inspectable Evaluation Prototype/);
  assert.match(html, /arithmetic, algebra, grammar and vocabulary, formal logic, pattern recognition, and uncertainty recognition/);
  assert.match(html, /Only the <strong>Full TanyaOS<\/strong> condition is currently available/);
  assert.match(html, /not a validated psychometric instrument/);
  assert.match(html, /does not establish broad ability, consciousness, or sentience/);
});


test("renders the standalone ForgeMCP product showcase", async () => {
  const response = await render("/projects/forgemcp");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<title>ForgeMCP/);
  assert.match(html, /Your creative applications/);
  assert.match(html, /What exactly is an MCP/);
  assert.match(html, /ForgeMCP is an original, free and open-source integration/);
  assert.match(html, /\/projects\/forgemcp\/banner\.png/);
  assert.doesNotMatch(html, /ForgeMCP identity and pipeline illustration\. Brand artwork, not a screenshot of the running tools\./);
  assert.match(html, /Validated development milestones/);
  assert.match(html, /Still in development/);
  assert.match(html, /github\.com\/mcographics\/ForgeMCP/);
});

test("renders ForgeAI with its official responsive banner and orbit emblem", async () => {
  const response = await render("/projects/forgeai");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<title>ForgeAI \| Intelligent 3D Creation/);
  assert.match(html, /src="\/projects\/forgeai\/banner-1916\.webp"/);
  assert.match(html, /srcSet="\/projects\/forgeai\/banner-1086\.webp 1086w, \/projects\/forgeai\/banner-1916\.webp 1916w"/);
  assert.match(html, /alt="Official ForgeAI Intelligent 3D Creation banner/);
  assert.match(html, /src="\/projects\/forgeai\/orbit-emblem-640\.webp"/);
  assert.match(html, /alt="Official ForgeAI Orbit Emblem\."/);
  assert.doesNotMatch(html, /FORGEMCP ECOSYSTEM|aria-hidden="true" style="width:220px/);
  for (const relativePath of [
    "../public/projects/forgeai/banner-1086.webp",
    "../public/projects/forgeai/banner-1916.webp",
    "../public/projects/forgeai/orbit-emblem-320.webp",
    "../public/projects/forgeai/orbit-emblem-640.webp",
  ]) {
    assert.ok((await readFile(new URL(relativePath, import.meta.url))).byteLength > 0, `${relativePath} should exist`);
  }
});
