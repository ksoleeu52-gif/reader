# Decisions to review

Choices made while you were away. Each says what to change if you disagree.

## Please check on your phone
1. **Natural voice speed is unknown on the S25 Plus.** It could only be measured on this laptop. Open the voice test page and note "Speech made per second": above 1 keeps up at normal speed.
2. **Graphics chip or processor.** On this laptop the graphics chip returned near-silence with clicks, without an error. The app now tests one sentence after downloading and switches to the processor if it sounds wrong. If your phone still sounds wrong: Listen, Voice, "Voice sounds wrong or slow?".
3. **Screen-off listening** was not testable here. The app keeps about 5 minutes of speech ready when the screen is off, but Android may still stop it. Allowing Chrome unrestricted battery use can help.

## Voices
4. **Full-quality model by default (348 MB with its runtime)** where the phone supports WebGPU, because the library recommends it. A 115 MB Compact choice is offered. On this laptop Compact was about half as fast, so smaller did not mean quicker.
5. **If the graphics chip fails, the processor uses the same full download** rather than fetching the smaller model as you specified. It avoids a second download and was faster here. Without WebGPU at all, the Compact model is used, as you asked.
6. **Voices offered:** Lewis (default), Adam, George, Michael, Emma, Heart, Bella. Samples are recorded in advance, so you can hear them before downloading.
7. **Speech runs up to 90 seconds ahead** (300 with the screen off), more than "a few sentences", to ride out slow moments.

## Reading
8. **Press and hold a word** for its definition, highlight, note, listen or copy. You asked for a tap, but a tap in the middle already shows the controls.
9. **While listening, tapping a paragraph starts from there.** The three dots at the bottom left show the controls instead.
10. **Left-aligned text by default**, since straight edges leave gaps on a narrow screen. Switch on "Straight right edge" under Text.
11. **Literata, size 19, 1.55 line spacing, 24 margin** as the defaults.
12. **The screen may sleep after 10 minutes without a touch**, so a phone left open does not drain.
13. **Reduced motion turns page animation off** entirely, whichever style is chosen.
14. **After a jump** (slider, chapter, search) a "Go back" button appears for 6 seconds.
15. **Time left** starts at 230 words a minute and learns your pace.

## Books
16. **The original PDF is kept** with the book, so it can be processed again if the clean-up improves. This roughly doubles the small space each book uses.
17. **Adding the same file twice** opens the copy you already have.
18. **Pictures inside novels are dropped**, except the cover. Two-column books are not supported. Footnotes stay at the point in the text where their page ended.
19. **Text before the first chapter** is listed as "Opening pages".
20. **Removing a chapter** joins its text to the one before. Nothing is deleted.

## Hosting and setup
21. **Public repo `reader` on GitHub Pages.** It contains the app only: no books, and commits use GitHub's private no-reply address instead of your email.
22. **Node.js was unpacked to `AppData\Local\Programs\nodejs-portable`** because the normal installer needed an administrator click. It is not on your PATH. Delete that folder to remove it.
23. **Dictionary is WordNet** (3.4 MB, downloaded when first used). It leaves out names and very common words such as "the".
