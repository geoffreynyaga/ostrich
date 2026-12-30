# Drone sizing compared with real aircraft

Written by `benchmark.test.ts`. Do not edit it by hand.

Each aircraft is designed from nothing but its layout, payload, flight time and cruise speed, with the app's own estimates for the rest. The result is set beside the published figures. A delta is ours less the real one, as a share of the real one. A real aircraft is not a correct answer, so a delta is a thing to watch and not an error.

Each design is made twice: with the app's default battery, and with one of 275 Wh/kg, the pack Foxtech lists for its Baby Shark. "None" means that no mass closes from the app's estimates. Figures nobody publishes are left out. Hover energy is not calculated.

## Empty mass by material

Empty mass is the aircraft ready to fly, without battery and payload. Ours is worked out at the published takeoff mass, so neither the flight nor the battery affects it. The app has one structure share for every material, so the deltas show what that leaves out. Percentages in brackets are shares of the takeoff mass.

| Material | Aircraft compared | Average delta | Average size of delta |
| --- | --- | --- | --- |
| Carbon fibre | 4 | +35% | 35% |
| Fibreglass | 0 |  |  |
| Kevlar or unnamed composite | 2 | +23% | 23% |
| Foam with carbon fibre | 0 |  |  |
| Foam | 1 | +40% | 40% |
| Not published | 4 | +5% | 14% |
| All | 11 | +23% | 26% |

| Material | Aircraft | Takeoff (kg) | Real (kg) | Ours (kg) | Delta |
| --- | --- | --- | --- | --- | --- |
| Carbon fibre | Mugin EV350 | 22.0 | 7.00 (32%) | 11.6 (53%) | +66% |
| Carbon fibre | Yangda FW250 | 12.0 | 5.50 (46%) | 6.87 (57%) | +25% |
| Carbon fibre | Yangda Sky Fury | 13.8 | 6.50 (47%) | 7.57 (55%) | +16% |
| Carbon fibre | Yangda FW320 Pro | 24.8 | 9.50 (38%) | 12.7 (51%) | +34% |
| Kevlar or unnamed composite | Foxtech Baby Shark 260 | 12.0 | 5.50 (46%) | 6.87 (57%) | +25% |
| Kevlar or unnamed composite | Foxtech Great Shark 330 | 20.0 | 9.00 (45%) | 10.8 (54%) | +20% |
| Foam | Foxtech Nimbus VTOL V2 | 6.00 | 2.85 (48%) | 3.99 (66%) | +40% |
| Not published | Yangda FW320 | 23.0 | 12.0 (52%) | 12.0 (52%) | 0% |
| Not published | Yangda Sky Whale Mini | 18.5 | 11.0 (59%) | 10.2 (55%) | -7% |
| Not published | Yangda Sky Whale | 34.0 | 18.5 (54%) | 16.5 (48%) | -11% |
| Not published | E-flite Apprentice STS trainer | 1.67 | 1.42 (85%) | 1.97 (118%) | +39% |

The bare frame, without motors and electronics, beside our structure:

| Material | Aircraft | Takeoff (kg) | Real (kg) | Ours (kg) | Delta |
| --- | --- | --- | --- | --- | --- |
| Carbon fibre | T-Drones VA23 | 12.5 | 2.00 (16%) | 3.13 (25%) | +56% |
| Kevlar or unnamed composite | Foxtech Baby Shark 260 | 12.0 | 2.68 (22%) | 3.00 (25%) | +12% |
| Kevlar or unnamed composite | Foxtech Great Shark 330 | 20.0 | 6.35 (32%) | 5.00 (25%) | -21% |
| Foam | HeeWing T1 Ranger VTOL | 0.50 | 0.20 (41%) | 0.13 (25%) | -39% |

## Our designs

With the default battery. No design closes for: Mugin EV350, Yangda Sky Fury, MakeFlyEasy Hero VTOL, MakeFlyEasy Striver Mini VTOL, MakeFlyEasy Fighter VTOL, T-Drones VA23, T-Drones VA17, ARACE Griffin Pro, ARACE Roc Pro, ARACE Phoenix.

| Quantity | Aircraft compared | Average delta | Average size of delta |
| --- | --- | --- | --- |
| Empty mass | 4 | +7% | 19% |
| Takeoff mass | 8 | -6% | 11% |
| Battery | 7 | -49% | 49% |
| Span | 8 | +18% | 24% |
| Wing area | 2 | +76% | 76% |
| Length | 7 | +33% | 43% |
| Stall speed | 4 | -12% | 12% |

With the 275 Wh/kg battery. No design closes for: Mugin EV350, T-Drones VA23, ARACE Roc Pro, ARACE Phoenix.

| Quantity | Aircraft compared | Average delta | Average size of delta |
| --- | --- | --- | --- |
| Empty mass | 5 | -13% | 22% |
| Takeoff mass | 13 | -14% | 25% |
| Battery | 11 | -44% | 46% |
| Span | 14 | 0% | 17% |
| Wing area | 5 | -9% | 34% |
| Length | 11 | +2% | 29% |
| Stall speed | 7 | +1% | 18% |

## Real aircraft in our flight model

This takes the published size, mass and battery and works out only how long it flies, so it tests drag and efficiency apart from the mass estimate.

| Quantity | Aircraft compared | Average delta | Average size of delta |
| --- | --- | --- | --- |
| Endurance | 12 | +84% | 86% |
| Range | 4 | +53% | 53% |

## Each aircraft

### Mugin EV350

Material: carbon fibre.

Flight: 2 kg payload for 180 min at 21 m/s. [Source](https://www.muginuav.com/product/mugin-ev350-carbon-fiber-full-electric-vtol-uav-platform/)

The product page gives 3 h beside the 2 kg payload. The maker's 2023 guide gives the same 3 h without a payload.

| Our design | Real | Ours, default battery | Delta | Ours, 275 Wh/kg battery | Delta |
| --- | --- | --- | --- | --- | --- |
| Empty mass (kg) | 7.00 | none |  | none |  |
| Takeoff mass (kg) | 23.0 | none |  | none |  |
| Battery (Wh) | 1421 | none |  | none |  |
| Span (m) | 3.50 | none |  | none |  |
| Wing area (m²) | 1.00 | none |  | none |  |
| Length (m) | 1.86 | none |  | none |  |
| Stall speed (m/s) | 16.0 | none |  | none |  |

| Real aircraft in our flight model | Published | Ours | Delta |
| --- | --- | --- | --- |
| Endurance (min) | 180 | 160 | -11% |
| Range (km) | 160 | 202 | +26% |

### Mugin EV460

Material: carbon fibre.

Flight: 8 kg payload for 90 min at 21 m/s. [Source](https://www.muginuav.com/product/mugin-ev460-full-electric-carbon-fiber-uav-platform-10kg-payload/)

The shorter end of 1.5 to 2 h, taken as the one with the heaviest payload.

| Our design | Real | Ours, default battery | Delta | Ours, 275 Wh/kg battery | Delta |
| --- | --- | --- | --- | --- | --- |
| Takeoff mass (kg) | 42.0 | 30.1 | -28% | 24.5 | -42% |
| Battery (Wh) | 2930 | 1291 | -56% | 1061 | -64% |
| Span (m) | 4.60 | 3.99 | -13% | 3.60 | -22% |
| Wing area (m²) | 1.60 | 1.77 | +11% | 1.44 | -10% |
| Length (m) | 2.18 | 2.16 | -1% | 1.95 | -11% |
| Stall speed (m/s) | 18.0 | 14.5 | -20% | 14.5 | -20% |

| Real aircraft in our flight model | Published | Ours | Delta |
| --- | --- | --- | --- |
| Endurance (min) | 90.0 | 196 | +118% |

### Yangda FW250

Material: carbon fibre.

Flight: 2 kg payload for 90 min at 19 m/s. [Source](https://www.yangdaonline.com/yangda-fw-250-fixed-wing-vtol-plane/)

The shorter end of 1.5 to 2.5 h, taken as the one with the heaviest payload.

| Our design | Real | Ours, default battery | Delta | Ours, 275 Wh/kg battery | Delta |
| --- | --- | --- | --- | --- | --- |
| Empty mass (kg) | 5.50 | 6.63 | +21% | 5.27 | -4% |
| Takeoff mass (kg) | 12.0 | 11.4 | -5% | 8.77 | -27% |
| Battery (Wh) | 1465 | 499 | -66% | 412 | -72% |
| Span (m) | 2.50 | 2.46 | -2% | 2.15 | -14% |
| Length (m) | 1.40 | 1.33 | -5% | 1.16 | -17% |
| Stall speed (m/s) | 16.0 | 14.5 | -10% | 14.5 | -9% |

| Real aircraft in our flight model | Published | Ours | Delta |
| --- | --- | --- | --- |
| Endurance (min) | 90.0 | 291 | +223% |

### Yangda Sky Fury

Material: carbon fibre.

Flight: 1.2 kg payload for 108 min at 19 m/s. [Source](https://www.yangdaonline.com/yangda-sky-fury-electric-long-endurance-vtol-drone/)

The shorter end of 1.8 to 2.6 h, taken as the one with the heaviest payload.

| Our design | Real | Ours, default battery | Delta | Ours, 275 Wh/kg battery | Delta |
| --- | --- | --- | --- | --- | --- |
| Empty mass (kg) | 6.50 | none |  | 4.74 | -27% |
| Takeoff mass (kg) | 13.8 | none |  | 7.52 | -45% |
| Battery (Wh) | 1465 | none |  | 433 | -70% |
| Span (m) | 2.51 | none |  | 1.99 | -21% |
| Length (m) | 1.46 | none |  | 1.08 | -26% |
| Stall speed (m/s) | 16.0 | none |  | 14.5 | -10% |

| Real aircraft in our flight model | Published | Ours | Delta |
| --- | --- | --- | --- |
| Endurance (min) | 108 | 240 | +122% |

### Yangda FW320

Material: not published.

Flight: 5 kg payload for 72 min at 19 m/s. [Source](https://www.yangdaonline.com/yangda-fw-320-fixed-wing-vtol-plane/)

The shorter end of 1.2 to 2.6 h, taken as the one with the heaviest payload.

| Our design | Real | Ours, default battery | Delta | Ours, 275 Wh/kg battery | Delta |
| --- | --- | --- | --- | --- | --- |
| Empty mass (kg) | 12.0 | 10.3 | -14% | 8.04 | -33% |
| Takeoff mass (kg) | 23.0 | 18.8 | -18% | 14.9 | -35% |
| Battery (Wh) | 1465 | 621 | -58% | 517 | -65% |
| Span (m) | 3.20 | 3.15 | -2% | 2.81 | -12% |
| Length (m) | 1.20 | 1.70 | +42% | 1.52 | +27% |
| Stall speed (m/s) | 16.0 | 14.5 | -10% | 14.5 | -10% |

| Real aircraft in our flight model | Published | Ours | Delta |
| --- | --- | --- | --- |
| Endurance (min) | 72.0 | 154 | +114% |

### Yangda Sky Whale

Material: not published.

Flight: 10 kg payload for 90 min at 19 m/s. [Source](https://www.yangdaonline.com/yangda-sky-whale-heavy-lift-long-endurance-electric-vtol-drone/)

| Our design | Real | Ours, default battery | Delta | Ours, 275 Wh/kg battery | Delta |
| --- | --- | --- | --- | --- | --- |
| Empty mass (kg) | 18.5 | 16.4 | -11% | 14.2 | -23% |
| Takeoff mass (kg) | 34.0 | 33.8 | -1% | 28.3 | -17% |
| Battery (Wh) | 2930 | 1333 | -55% | 1138 | -61% |
| Span (m) | 3.91 | 4.23 | +8% | 3.87 | -1% |
| Length (m) | 1.93 | 2.29 | +18% | 2.09 | +8% |
| Stall speed (m/s) | 16.0 | 14.5 | -10% | 14.5 | -10% |

| Real aircraft in our flight model | Published | Ours | Delta |
| --- | --- | --- | --- |
| Endurance (min) | 90.0 | 218 | +142% |

### MakeFlyEasy Hero VTOL

Material: EPO foam and carbon fibre.

Flight: 0.6 kg payload for 136 min at 19 m/s. [Source](https://www.3dxr.co.uk/products/make-fly-easy-mfe-hero-2180mm-wingspan-vtol)

| Our design | Real | Ours, default battery | Delta | Ours, 275 Wh/kg battery | Delta |
| --- | --- | --- | --- | --- | --- |
| Takeoff mass (kg) | 6.65 | none |  | 7.32 | +10% |
| Battery (Wh) | 488 | none |  | 521 | +7% |
| Span (m) | 2.18 | none |  | 1.97 | -10% |
| Wing area (m²) | 0.53 | none |  | 0.43 | -19% |
| Stall speed (m/s) | 12.0 | none |  | 14.5 | +21% |

| Real aircraft in our flight model | Published | Ours | Delta |
| --- | --- | --- | --- |
| Endurance (min) | 136 | 140 | +3% |
| Range (km) | 144 | 160 | +11% |

### MakeFlyEasy Striver Mini VTOL

Material: EPO foam and carbon fibre.

Flight: 0.6 kg payload for 107 min at 19 m/s. [Source](https://ardupilot.org/plane/docs/common-makeflyeasy-striver-mini-vtol.html)

| Our design | Real | Ours, default battery | Delta | Ours, 275 Wh/kg battery | Delta |
| --- | --- | --- | --- | --- | --- |
| Takeoff mass (kg) | 6.80 | none |  | 6.09 | -10% |
| Battery (Wh) | 488 | none |  | 363 | -26% |
| Span (m) | 2.10 | none |  | 1.80 | -14% |
| Wing area (m²) | 0.59 | none |  | 0.36 | -39% |
| Length (m) | 1.20 | none |  | 0.97 | -19% |

| Real aircraft in our flight model | Published | Ours | Delta |
| --- | --- | --- | --- |
| Endurance (min) | 107 | 130 | +22% |
| Range (km) | 115 | 148 | +29% |

### MakeFlyEasy Believer

Material: EPO foam.

Flight: 0.67 kg payload for 75 min at 20 m/s. [Source](https://www.3dxr.co.uk/products/make-fly-easy-mfe-believer-kit)

The time is the published 90 km at the published cruise speed.

| Our design | Real | Ours, default battery | Delta | Ours, 275 Wh/kg battery | Delta |
| --- | --- | --- | --- | --- | --- |
| Takeoff mass (kg) | 5.00 | 4.89 | -2% | 3.25 | -35% |
| Battery (Wh) | 488 | 327 | -33% | 228 | -53% |
| Span (m) | 1.96 | 3.33 | +70% | 2.72 | +39% |
| Wing area (m²) | 0.51 | 1.23 | +142% | 0.82 | +61% |
| Length (m) | 1.07 | 2.18 | +104% | 1.78 | +66% |

| Real aircraft in our flight model | Published | Ours | Delta |
| --- | --- | --- | --- |
| Endurance (min) | 75.0 | 185 | +147% |
| Range (km) | 90.0 | 222 | +147% |

### MakeFlyEasy Fighter VTOL

Material: EPO foam and carbon fibre.

Flight: 0.6 kg payload for 147 min at 17 m/s. [Source](https://www.3dxr.co.uk/products/make-fly-easy-mfe-fighter-2430mm-wingspan-vtol)

The time is the published 150 km at the slowest published cruise speed.

| Our design | Real | Ours, default battery | Delta | Ours, 275 Wh/kg battery | Delta |
| --- | --- | --- | --- | --- | --- |
| Span (m) | 2.43 | none |  | 1.99 | -18% |
| Wing area (m²) | 0.72 | none |  | 0.44 | -39% |
| Length (m) | 1.45 | none |  | 1.08 | -26% |
| Stall speed (m/s) | 10.0 | none |  | 14.5 | +45% |

### T-Drones VA23

Material: carbon fibre.

Flight: 1.5 kg payload for 180 min at 18 m/s. [Source](https://www.3dxr.co.uk/products/t-drones-va23)

| Our design | Real | Ours, default battery | Delta | Ours, 275 Wh/kg battery | Delta |
| --- | --- | --- | --- | --- | --- |
| Span (m) | 2.30 | none |  | none |  |
| Length (m) | 1.25 | none |  | none |  |

### T-Drones VA17

Material: carbon fibre and EPP foam.

Flight: 0.8 kg payload for 120 min at 15 m/s. [Source](https://www.3dxr.co.uk/products/t-drones-va17-tilt-rotor-vtol-pnp)

| Our design | Real | Ours, default battery | Delta | Ours, 275 Wh/kg battery | Delta |
| --- | --- | --- | --- | --- | --- |
| Takeoff mass (kg) | 4.30 | none |  | 6.19 | +44% |
| Battery (Wh) | 429 | none |  | 385 | -10% |
| Span (m) | 1.68 | none |  | 1.81 | +8% |
| Length (m) | 1.18 | none |  | 0.98 | -17% |

| Real aircraft in our flight model | Published | Ours | Delta |
| --- | --- | --- | --- |
| Endurance (min) | 120 | 181 | +51% |

### Foxtech Nimbus VTOL V2

Material: EPO foam.

Flight: 0.8 kg payload for 50 min at 15 m/s. [Source](https://www.foxtechfpv.com/product/fixedwing/2008202-Nimbus-manual-en.pdf)

The time is from sUAS News, for a 10 Ah pack. The maker gives this as the longest flight and does not say with which payload.

| Our design | Real | Ours, default battery | Delta | Ours, 275 Wh/kg battery | Delta |
| --- | --- | --- | --- | --- | --- |
| Empty mass (kg) | 2.85 | 3.73 | +31% | 3.52 | +23% |
| Takeoff mass (kg) | 6.00 | 5.36 | -11% | 4.83 | -20% |
| Battery (Wh) | 222 | 149 | -33% | 140 | -37% |
| Span (m) | 1.80 | 1.69 | -6% | 1.60 | -11% |
| Length (m) | 1.30 | 0.91 | -30% | 0.86 | -34% |

| Real aircraft in our flight model | Published | Ours | Delta |
| --- | --- | --- | --- |
| Endurance (min) | 50.0 | 71.3 | +43% |

### ARACE Griffin Pro

Material: composite.

Flight: 1.9 kg payload for 150 min at 15 m/s. [Source](https://araceuas.com/griffin-pro/)

The maker gives this time for a typical payload. The heaviest is used here.

| Our design | Real | Ours, default battery | Delta | Ours, 275 Wh/kg battery | Delta |
| --- | --- | --- | --- | --- | --- |
| Takeoff mass (kg) | 8.50 | none |  | 10.1 | +19% |
| Span (m) | 2.13 | none |  | 2.32 | +9% |

### ARACE Roc Pro

Material: composite.

Flight: 3 kg payload for 210 min at 19.4 m/s. [Source](https://araceuas.com/roc-pro/)

The maker gives this as the longest flight and does not say with which payload. Its page gives both 210 min and 4 h.

| Our design | Real | Ours, default battery | Delta | Ours, 275 Wh/kg battery | Delta |
| --- | --- | --- | --- | --- | --- |
| Takeoff mass (kg) | 15.0 | none |  | none |  |
| Span (m) | 3.40 | none |  | none |  |

### ARACE Phoenix

Material: not published.

Flight: 2 kg payload for 360 min at 16 m/s. [Source](https://araceuas.com/phoenix/)

The maker gives this as the longest flight and does not say with which payload.

| Our design | Real | Ours, default battery | Delta | Ours, 275 Wh/kg battery | Delta |
| --- | --- | --- | --- | --- | --- |
| Takeoff mass (kg) | 12.5 | none |  | none |  |
| Span (m) | 2.29 | none |  | none |  |

### WingtraOne GEN II

Material: not published.

Flight: 0.8 kg payload for 49 min at 16 m/s. [Source](https://www.korecgroup.com/wp-content/uploads/2023/12/Wingtra-Technical-Specifications.pdf)

The time is for its RGB61 camera, the shortest of those listed.

| Our design | Real | Ours, default battery | Delta | Ours, 275 Wh/kg battery | Delta |
| --- | --- | --- | --- | --- | --- |
| Takeoff mass (kg) | 4.50 | 4.58 | +2% | 4.25 | -6% |
| Battery (Wh) | 198 | 117 | -41% | 123 | -38% |
| Span (m) | 1.25 | 1.69 | +35% | 1.63 | +30% |

| Real aircraft in our flight model | Published | Ours | Delta |
| --- | --- | --- | --- |
| Endurance (min) | 49.0 | 66.0 | +35% |

### AeroVironment Puma 3 AE

Material: not published.

Flight: 1.8 kg payload for 180 min at 13.1 m/s. [Source](https://www.avinc.com/wp-content/uploads/2026/03/2025_Puma3AE_Datasheet_250707_v08.pdf)

The maker gives this time for its standard sensor and does not give the mass of that sensor. The 4 lb payload limit is used here.

| Our design | Real | Ours, default battery | Delta | Ours, 275 Wh/kg battery | Delta |
| --- | --- | --- | --- | --- | --- |
| Takeoff mass (kg) | 7.10 | 8.38 | +18% | 6.07 | -15% |
| Span (m) | 2.80 | 4.36 | +56% | 3.71 | +33% |
| Length (m) | 1.40 | 2.86 | +104% | 2.43 | +74% |
