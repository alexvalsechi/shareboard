---
name: Shareboard
description: A familiar shared whiteboard with quiet chrome and cobalt tools.
colors:
  accent: "#3457de"
  accent-hover: "#2446c3"
  accent-tint: "#e8edff"
  active-ink: "#294cce"
  ink: "#202633"
  muted: "#626b7c"
  surface: "#fff"
  app-bg: "#f5f6f8"
  home-bg: "#f8f9fc"
  canvas: "#fdfdfe"
  line: "#e4e7ed"
  hover: "#f0f2f7"
  secondary: "#eff2f9"
  secondary-hover: "#e2e8f5"
  secondary-ink: "#394766"
  input-line: "#dce1ea"
  chip: "#f1f3f8"
  chip-ink: "#59647a"
  drawing-red: "#d74747"
  drawing-green: "#238568"
  drawing-mustard: "#bb791c"
  drawing-purple: "#9857b8"
  warning-bg: "#fff2d4"
  warning-ink: "#795c22"
  error-bg: "#ffeded"
  error-ink: "#a23737"
  focus: "#3457de80"
typography:
  display:
    fontFamily: '"Manrope Variable", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "clamp(2.7rem, 4.3vw, 4.5rem)"
    fontWeight: 750
    lineHeight: 1.14
  title:
    fontFamily: '"Manrope Variable", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "1.3125rem"
    fontWeight: 750
    lineHeight: 1.4
    letterSpacing: "-0.035em"
  body:
    fontFamily: '"Manrope Variable", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "1rem"
    fontWeight: 400
  label:
    fontFamily: '"Manrope Variable", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "0.875rem"
    fontWeight: 650
    lineHeight: 1.4
  metadata:
    fontFamily: '"Manrope Variable", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "0.75rem"
    fontWeight: 400
rounded:
  compact: "6px"
  icon: "8px"
  button: "9px"
  field: "10px"
  panel: "12px"
  dialog: "18px"
  swatch: "50%"
spacing:
  tight: "4px"
  compact: "6px"
  small: "8px"
  control: "10px"
  group: "12px"
  content: "16px"
  canvas-inset: "20px"
  section: "24px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.surface}"
    typography: "{typography.label}"
    rounded: "{rounded.button}"
    padding: "10px 17px"
  button-primary-hover:
    backgroundColor: "{colors.accent-hover}"
  button-secondary:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.secondary-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.button}"
    padding: "10px 17px"
  button-secondary-hover:
    backgroundColor: "{colors.secondary-hover}"
  button-icon:
    textColor: "{colors.ink}"
    rounded: "{rounded.icon}"
    width: "40px"
    height: "40px"
  button-icon-hover:
    backgroundColor: "{colors.hover}"
  button-icon-active:
    backgroundColor: "{colors.accent-tint}"
    textColor: "{colors.active-ink}"
  input-code:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.icon}"
    height: "42px"
  room-chip:
    backgroundColor: "{colors.chip}"
    textColor: "{colors.chip-ink}"
    typography: "{typography.metadata}"
    rounded: "{rounded.compact}"
    padding: "7px 9px"
  tool-rail:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.panel}"
    padding: "6px"
  dialog:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.dialog}"
    padding: "28px"
    width: "calc(100vw - 32px)"
  people-trigger:
    textColor: "{colors.muted}"
    rounded: "{rounded.icon}"
    padding: "0 9px"
  people-trigger-active:
    backgroundColor: "#edf1ff"
    textColor: "{colors.accent}"
  people-popover:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "14px"
    padding: "16px"
    width: "340px"
  person-row:
    rounded: "{rounded.icon}"
    padding: "8px 6px"
  person-row-selected:
    backgroundColor: "#edf1ff"
  follow-person-banner:
    backgroundColor: "#edf1ff"
    textColor: "{colors.active-ink}"
    rounded: "{rounded.field}"
    padding: "6px 7px 6px 14px"
---

# Design System: Shareboard

## Overview

**Creative North Star: "A familiar shared whiteboard"**

Shareboard follows the Miro and Sketchy Draw references pinned in the brief: white drawing paper, cool gray chrome, graphite lettering, cobalt actions, and rounded tool controls. The shared canvas is the working surface. Controls stay compact and recognizable so drawing, moving, sharing, and presenting remain the visual priorities.

The atmosphere is calm, practical, and welcoming. Manrope Variable provides one UI voice; Lucide line icons provide one tool vocabulary. The interface adapts around the canvas for iPad drawing and a second screen used for presentation. The direction contract in `index.html` records seed `0fccd5b5`; the explicitly pinned familiar whiteboard world is authoritative over a direction roll.

**Key Characteristics:**

- White canvas and cool neutral surfaces.
- Cobalt actions and pale cobalt selection states.
- Compact, rounded floating tools with restrained structural shadows.
- A functional shared canvas with an adaptive tool rail and quieter presentation chrome.

## Colors

The palette keeps application chrome neutral and uses a clear cobalt for actions; drawing pigments belong to the content being made.

### Primary

- **Cobalt** (`accent`): creation, sharing, active links, brand mark, and focus identity. `accent-hover` deepens primary actions; `accent-tint` and `active-ink` identify selected tools.

### Secondary

- **Drawing pigments** (`drawing-red`, `drawing-green`, `drawing-mustard`, `drawing-purple`): the canvas palette alongside graphite and cobalt. They do not establish competing navigation accents.
- **Warning paper and ink** (`warning-bg`, `warning-ink`): connection feedback.
- **Error paper and ink** (`error-bg`, `error-ink`): saving feedback requiring attention.

### Neutral

- **Graphite and slate** (`ink`, `muted`): primary lettering and supporting information.
- **White and cool paper** (`surface`, `app-bg`, `home-bg`, `canvas`): controls, page background, entry surface, and drawing surface respectively.
- **Cool lines** (`line`, `input-line`): separators and field boundaries.
- **Quiet control tones** (`hover`, `secondary`, `secondary-hover`, `secondary-ink`, `chip`, `chip-ink`): secondary actions, hover feedback, and room codes.
- **Cobalt focus veil** (`focus`): translucent keyboard focus outlines.

**The One Chrome Accent Rule.** Cobalt owns application actions and selection; the other saturated colors are canvas pigments or explicit status feedback.

## Typography

**Display and UI Font:** Manrope Variable, self-hosted through the application bundle, with the system fallbacks in the frontmatter.

**Character:** Geometric but approachable, with strong action labels and tightly tracked headings. A variable font supports the implemented intermediate weights rather than forcing all emphasis to a single bold weight.

### Hierarchy

- **Display:** The entry heading uses the `display` token. Its responsive rules set (3.25rem) below (1100px), (3.3rem) below (760px), and (2.8rem) below (550px).
- **Title:** Dialog headings use `title`; the narrow-screen title becomes (1.2rem). Board titles use a compact (0.875rem), weight (650), with smaller responsive variants.
- **Body:** The root size is the `body` token. Supporting dialog/help prose uses (0.875rem) with line heights from (1.75) to (1.8). Entry prose uses (1.0625rem) at wide sizes with a (1.85) line height.
- **Label:** Standard text buttons use `label`. Large creation actions use (0.9375rem); utility labels are often smaller.
- **Metadata:** The `metadata` token describes the repeated (0.75rem) room codes, helper text, and zoom labels. Other implemented compact metadata uses (0.8125rem), (0.6875rem), and mobile sync status (0.625rem). These are recorded context-specific sizes, not a new minimum type standard.

Code strings use tracking: room chips (0.11em), entry codes (0.13em), and the prominent sharing code (0.2em). Zoom percentages use tabular numerals. The current entry display and brand tracking (-0.045em) is an observed exception, not a normative rule for new typography. Canvas-authored text has its own system sans-serif rendering and zoom-dependent size; it is distinct from UI typography.

## Layout

The workspace fills the dynamic viewport (100dvh) and divides into a compact header and a flexible, clipped canvas. The wide header is (74px) high; a presentation header is (64px). White controls float over the drawing surface: style properties at the upper left, the vertical tool rail below them, history at the upper right, zoom at the lower left, and canvas options at the lower right. Wide canvas control insets are (20px).

The entry screen uses a centered two-column container, width `min(1320px, 89%)`, with text and a drawing preview. At (760px) and below it becomes one column at (88%) width. Recent-board links move from three columns to two, then one below (550px). This composition belongs to the entry screen rather than every future surface.

At (1100px), secondary hints and toggle text reduce. At (760px), identity and presence become more compact, canvas insets tighten, and the fill toggle uses its icon. At (550px), the tool rail becomes a horizontal strip above the bottom controls, the share action becomes an icon, and properties span the available width. The ten tools remain available. A separate short-viewport rule at maximum height (680px), above width (550px), reduces the vertical rail's density.

Spacing follows the small steps in the frontmatter, with compact gaps inside control clusters and more space between independent groups. The canvas receives remaining space; do not wrap the workspace in a page-width card.

**The Canvas First Rule.** Adapt the chrome around the drawing surface and preserve access to drawing, movement, zoom, and sharing when the viewport contracts.

## Elevation & Depth

Depth combines white surfaces, cool separators, and soft shadows. Floating tool groups share the low structural shadow; menus and dialogs lift further because they cover other controls. The canvas itself remains quiet and flat. Exact shadow values, backdrop treatment, and motion extensions live in `.impeccable/design.json`.

### Shadow Vocabulary

- **Floating controls:** The root shadow supports the tool rail, properties, history, zoom, and small floating actions.
- **Menu:** A stronger, broader shadow distinguishes the options menu from its anchor.
- **Dialog:** A wide shadow and translucent dark backdrop establish a modal layer.
- **Entry preview:** A soft broad shadow belongs to the drawing preview, whose slight rotation is an entry illustration treatment.

**The Functional Elevation Rule.** Elevation explains an overlay or a floating control; it must not compete with the marks on the canvas.

State feedback uses background and text-color transitions (0.16s). The loading icon spins over (1s) with linear easing. Reduced-motion preferences remove transitions and reduce animation duration.

## Shapes

Controls are gently rounded rectangles. Icon buttons use the `icon` radius, text buttons use `button`, and floating tool groups use `panel`. Chips use `compact`; sharing fields use `field`. Dialogs use `dialog`, reducing to (15px) on narrow screens. The circular palette swatches use `swatch`.

Thin cool borders organize the header, inputs, and supporting lists. Control groups use shadows rather than heavy enclosing outlines. The dotted canvas and simple geometric drawing tools provide the recognizable whiteboard texture. The preview's rotation is not a default card transform.

## Components

### Buttons

Clear action hierarchy, with compact labels and familiar icons. Standard text buttons have a minimum height of (42px), gap (9px), and the padding and radius in the component tokens. Primary uses cobalt and white, with the darker hover state; secondary uses cool tinted paper and slate text. The entry creation action is larger, with a minimum height of (52px).

Icon buttons are square (40px), growing to (42px) in the wide tool rail, and use a pale neutral hover. Active tools use the cobalt tint and active ink. Disabled controls use opacity (0.38). Keyboard focus uses a visible cobalt outline (3px), offset (3px); compact toggle labels use a (2px) focus-within outline.

### Chips

Room codes sit in a cool neutral chip with modest tracking and the `room-chip` token. Their role is identification rather than a call to action. Responsive layouts shrink the chip and eventually hide the redundant header code while sharing remains available.

### Cards / Containers

Floating white tool groups use the panel radius and low structural shadow. Dialogs are white, padded containers with a maximum width of (510px), or (640px) for help, and a maximum height of `calc(100dvh - 40px)`. They use native modal behavior, a labelled heading, and a close action. Narrow screens reduce dialog padding to (22px).

### Inputs / Fields

The code-entry group is a white, cool-bordered field at (42px) high, with a tracked input and an arrow submit action. Sharing links use a rounded bordered row combining a link icon, a selectable read-only input, and a primary copy action. Editing a board title uses a cobalt underline and pale background. Preserve visible focus and real error feedback.

### Navigation

The header contains the brand, editable board identity, connection state, presence, room code, and sharing actions. Responsive reduction removes secondary text before reducing access to primary actions. The options menu uses icon-and-label rows, a neutral hover, and a visible dismiss layer. Sharing modes use a cool segmented track with a white selected tab and subtle shadow.

### Adaptive Tool Rail and Shared Canvas

The rail presents selection, hand, pen, eraser, rectangle, ellipse, diamond, arrow, line, and text in a consistent Lucide stroke style. Tools expose accessible names, shortcut hints, and pressed state. The rail changes orientation on narrow screens; it does not become a decorative mockup.

The companion properties group contains six circular pigment choices, three line widths, and a fill toggle. A selected swatch has an outline in its own pigment and a check mark. Zoom controls use a percentage readout and fit action. Presentation mode removes editing tools and offers an explicit follow action. Connection banners, save errors, and toasts report actual state without obscuring the primary drawing area unnecessarily.

**The One Icon Voice Rule.** Use Lucide line icons consistently for application controls, with accessible text names even when a responsive layout hides the visible label.

### People Popover

The online count is a button with a Users icon and an expanded state. Its hover, open, and active-follow states use pale cobalt and cobalt ink. It opens a white participant panel with the scoped `people-popover` token, a soft shadow, and a maximum width of `calc(100vw - 24px)`. The panel scrolls within `calc(100dvh - 100px)`; at (550px) and below it is fixed below the header, (70px) from the top and (12px) from the right. The count remains available on narrow screens.

The optional own-name field is a browser-saved anonymous label, not an account identity. It uses a minimum height of (40px), padding (9px 11px), a cool line border, and gently rounded corners (7px). Saving occurs on blur or Enter. The current person appears first with “(você)” and an Edição or Apresentação role. Other rows expose “Acompanhar”; the followed row uses the pale cobalt selected state, a check, and “Seguindo”. Rows have a minimum height of (58px), circular initials (30px), and names that truncate before the action. Names use (0.8125rem), while roles and action metadata use (0.6875rem) in this compact component. Outside click and Escape dismiss the panel; Escape and its close action restore focus to the count button.

### Pencil Mode

The lower canvas options include a ShieldCheck button named “Modo Pencil”, with a minimum target of (44px) and `aria-pressed`. Active mode uses pale cobalt, active ink and a visible “Pencil” label, hidden only below (380px). The optional finger-drawing toggle is omitted in this state. An accessible description explains the continuous touch lock and its explicit release. Pencil use on the editing canvas activates the mode automatically; the browser remembers it across reloads. Lifting the tip ends only a stroke. Fingers and pinch remain blocked on the canvas and chrome until the person turns the mode off with Pencil, mouse or keyboard, or removes their hand and gives two separate short taps on the mode control. A single tap, a long resting contact and multiple contacts cannot release the mode. The Pencil continues to operate tools and zoom, including the hand tool. No timeout or focus change silently releases this state.

### Named Follow Lock

Following another person displays a pale cobalt lock banner at the top center of the canvas. It names the followed person, announces status, and keeps an explicit white “Parar de acompanhar” button. The name truncates before this action. At (550px) and below, the stop label collapses to its X icon while retaining the accessible name; the banner moves to a (12px) top inset.

This is a visible interaction lock: drawing tools, properties, history, and the finger toggle are hidden; canvas drawing and navigation are locked; zoom, reset, and fit controls remain visible but disabled. The canvas accessible description names the followed person and explains how to resume interaction. The generic presentation auto-fit follow action is omitted while following a person. Stop or Escape releases the lock, and the lock ends when that participant leaves. Position and zoom preserve the same world center and scale across different window sizes. This scoped state keeps the established Manrope, Lucide, white, cool gray, and cobalt language.

## Do's and Don'ts

### Do:

- **Do** keep white drawing paper, cool gray chrome, graphite text, and cobalt actions as the shared visual world.
- **Do** use the self-hosted Manrope Variable UI family and consistent Lucide icons.
- **Do** adapt tool orientation and secondary labels while keeping the core canvas controls available.
- **Do** preserve visible focus, selected states, disabled states, and truthful connection/save feedback.
- **Do** use the frontmatter as the normative token source and the sidecar for shadows, motion, breakpoints, and component previews.

### Don't:

- **Don't** introduce competing saturated chrome accents from the drawing palette.
- **Don't** promote entry-preview rotation or a single surface's composition into a global container rule.
- **Don't** replace functional canvas controls with decorative representations of tools.
- **Don't** generalize the smallest compact metadata sizes into the default for new body copy.
