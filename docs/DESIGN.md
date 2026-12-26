# Disktree design

Disktree helps people free disk space. **Clean up** is the main view: what the cleanup rules recommend removing, grouped by rule, with a checkbox for each group and each item. **Explore** is the treemap for finding everything else. The right panel always shows what is selected for removal and the removal actions. In Explore, it also has a Details tab.

## Foundations

- Colors, radii and chart tints are theme tokens in `theme.json`. Light and dark both follow the system. Presentation code uses token classes only; tile tints are data colors (`sizeStops`).
- `src/ui/` is the only layer that styles `nsh/base` controls: Button, IconButton, Badge, Checkbox, Switch, Tabs, Input, Menu/MenuItem, SidePanel, SectionHeader, EmptyState, SizeBar, IconSlot. Features compose them and never style controls themselves.
- Type: the system font for the UI. Monospace only for sizes, paths and counts.
- Radius scale: `--radius` 8 (cards, panels), `--radius-control` 6 (buttons, inputs), `--radius-tile` 4 (treemap tiles).
- Window buttons: nothing of ours sits under them. The title bar row pads by `titleBar()`, and `SidePanel` starts below the title bar where the buttons are at the right (Linux, Windows).
- Icons: Tabler through `nsh-icon`. Icon-only buttons carry a tooltip with their shortcut.

## Motion inventory

Tokens live in `src/ui/surface.tsx` (`motion`).

| Change | Tool | Token |
| --- | --- | --- |
| Window content first appears | opacity timing | 680 ms, ease-out (0.16, 1, 0.3, 1) |
| Clean up group expands or collapses | `Collapsible reveal` + `LayoutAnimation` for the chevron | spring `settle` (320/32); 200 ms |
| Size bars (groups, details, disk free) change | `SizeBar` scaleX spring | `settle` |
| Clean up / Explore and Details / Selected switch | panel opacity + 8 pt slide | `enter` 220 ms |
| Tabs selection | `nsh/base` Tabs sliding indicator | built-in |
| Treemap layout changes (open folder, metric, removal) | `LayoutAnimation` | `layout` 320 ms; deletes fade 160 ms |
| Treemap zoom | camera scale timing | `enter` 220 ms |
| Scanning / removing | 2 pt sweep line under the title bar | 1700 ms linear loop |
| Rules panel | `Sheet` slide from the right, backdrop fade | built-in |
| Button press | scale 0.97 (icon buttons 0.95) | transition |

With reduced motion, everything above becomes an instant change, and the sweep line becomes a static full bar.

## Keyboard

- ⌘1 / ⌘2 switch between Clean up and Explore. ⌘R rescans. Esc closes the rules panel or menus.
- In Explore: ↑/↓ select, Enter opens, Space marks, ⌥↑ goes to the parent folder, and ⌘+ / ⌘− / ⌘0 zoom.
- Every control is a Button, Checkbox, Switch, Tab or Input from `nsh/base`, with a name for screen readers.
