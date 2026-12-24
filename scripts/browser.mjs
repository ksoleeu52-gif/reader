// Opens the installed Chrome at Galaxy S25 Plus size for the checks in scripts/.
import puppeteer from 'puppeteer-core';
import os from 'node:os';
import path from 'node:path';
export const PHONE = { width: 412, height: 780, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
export const launch = (profile = 'default', extra = []) =>
  puppeteer.launch({
    executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true,
    userDataDir: path.join(process.env.READER_PROFILES ?? os.tmpdir(), 'reader-chrome-' + profile),
    args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', ...extra],
    protocolTimeout: 120_000,
  });
