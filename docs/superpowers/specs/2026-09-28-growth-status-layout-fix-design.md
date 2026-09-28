# Growth Status Layout Fix

## Problem

The four growth metrics currently place a large, absolutely positioned buddy in the same lower-right space as right-aligned text. The idle animation moves the buddy upward, so the artwork crosses the value—most visibly for `15 XP`, `1 天`, and `0/2`. The overlap is structural rather than an animation-timing defect.

## Approved Direction

Use a three-layer “status pod” for every metric:

```text
┌──────────┐
│  LABEL   │
│  BUDDY   │
│ [ VALUE ]│
└──────────┘
```

- Keep the existing blue, violet, amber, and mint semantic palette.
- Center the label, buddy, and value on separate grid rows.
- Place the value in a quiet, translucent pill so it stays readable over every card color.
- Constrain animation to the buddy's middle row. Labels and values never transform.
- Preserve the current buddy artwork; this is a layout correction, not an asset redesign.

The signature detail is the mascot sitting inside a dedicated “display bay,” with the metric value anchored beneath it like an instrument readout. This fits the SQL-learning product better than a generic dashboard statistic.

## Responsive and Accessibility Behavior

Desktop and compact variants share the same internal structure. Compact cards may reduce buddy size and spacing, but must keep all three rows distinct. Long values must remain contained without colliding with artwork. Existing links, accessible names, keyboard focus, and reduced-motion behavior remain unchanged.

## Implementation and Verification

Add a dedicated buddy wrapper in `GrowthStatus.tsx` and replace overlapping absolute positioning with a card-local grid in `global.css`. Add a regression assertion for the new structure, then verify focused unit tests, the full test suite, production build, and Playwright screenshots at desktop and mobile widths.
