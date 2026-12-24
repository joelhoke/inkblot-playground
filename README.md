# Inkblot

A browser studio for making folded ink prints. Everything runs locally. The app uses Canvas 2D, pointer input and a worker for the ink simulation.

## Open it

Open [dist/index.html](dist/index.html) on GitHub, click **Download raw file**, then open the downloaded HTML file in your browser. The standalone build includes the renderer, icons, styles and worker. It runs offline without installation.

For development with Node 20 or later, run the following commands from this folder.

```sh
npm ci
npm run dev
```

Open [the local studio](http://127.0.0.1:5173/). Reload after editing source files. Set the PORT environment variable to use another port. Run `npm test` for the engine tests and `npm run build` to regenerate the standalone file.

## Make a print

- Tap or drag on the paper to start your own sheet. **Edit sample** keeps the opening study as a starting point. Its original three drops and fold are editable through Undo.
- Select an ink well, or drag from it to place a drop without leaving a trail. Start on the paper to draw out a finite drop.
- Tap **+** beside the inks, enter a hex color like `#1F8A70` or `f48`, and press Enter or **Use ink**. Tap **+** again to reuse a recent custom color from this sheet or enter another. Drag the filled well directly onto the paper to place a drop.
- Tap **Fold**, or hold it longer for more pressure. Slide from the button onto the closed paper and rub to spread ink locally. Release to reveal. Press Escape to cancel a gesture.
- Wet patches reflect light. The timer follows the last wet spot. Fine flecks may dry in under a minute. Pressed washes take around two minutes and thick pools take around six. **Dry Now** sets all marks in place. Fresh ink can still print over them.
- **Undo** restores the previous marks and their remaining moisture. Repeating a tap fold within one second of undoing it recovers the same impression. A later press uses the current moisture.
- **Palettes** changes the available ink wells and recolors the print. The toolbar remembers your last well in each palette. New drops use the well or custom hex you choose, even after folding. Choose **Original inks** to see all your marks in their original colors.
- Choose **Palettes → Custom palette** to start from the current colors. Name the set and pick 2–8 colors, or paste a list such as `#212b50, #f18b72, #ede297` into a color field. Choose how to recolor existing marks, then click **Save & use**.
- Custom palettes are stored in this browser. Use the pencil next to a palette to edit or delete it. Each saved print includes its current palette and the colors used for its drops. Open it elsewhere and use the pencil to save a copy of an imported palette.
- **Save** downloads a portable `.inkblot` project. **Open** or drop the project onto the studio to resume. The project clock pauses at save and resumes after loading. **Export PNG** captures the paper and ink at 3600 × 2400, including wet highlights.
- Use Tab to focus the sheet. Arrow keys aim, Shift moves farther and Space or Enter drops ink. F folds. Command or Control with Z, S or O undoes, saves or opens a project.

## How it works

The sheet has its own 1200 × 800 coordinates. Every gesture stores its layout, elapsed time and random seed. The ink model is a procedural approximation of pigment and moisture. It uses tapered liquid fronts, pressure, multiscale displacement and local drying rates. Wet impressions share folded coordinates. Absorbed pigment stays on the original side.

The version 1 project stores the entire sequence of actions as JSON, along with paper time, identity and palette. Replaying the sequence reproduces the sheet and its gesture history. The worker caches recent states and periodic checkpoints. Changing a palette recomputes color separately from the paper geometry. File loading stages the project in another worker so canceling leaves the open study intact.

- `src/core/paper.js` defines paper units, inks, palettes and per-gesture deposits.
- `src/core/study.js` handles project validation, time, Undo and the opening study.
- `src/core/sheet.js` and `press.js` track local pigment, spread and transfer.
- `src/core/render.js` renders the print, palette and moisture highlights.
- `src/worker.js` runs the renderer. `src/app.js` manages the controls and paper motion.
- `src/palettes.js` manages the palette menu, editor and local library.
- `scripts/build.mjs` packages these modules with esbuild. There are no runtime packages.

Save projects explicitly before closing. The studio does not upload projects or keep a cloud copy. Extremely long studies use more memory and take longer to reopen. The file picker accepts projects up to 32 MiB. Exported PNGs are flat images and can be viewed independently of Inkblot.
