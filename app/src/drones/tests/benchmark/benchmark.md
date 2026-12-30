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
| Empty mass | 4 | +6% | 19% |
| Takeoff mass | 8 | -9% | 12% |
| Battery | 7 | -51% | 51% |
| Span | 8 | +16% | 22% |
| Wing area | 2 | +61% | 61% |
| Length | 7 | +30% | 41% |
| Stall speed | 4 | -12% | 12% |

With the 275 Wh/kg battery. No design closes for: Mugin EV350, MakeFlyEasy Fighter VTOL, T-Drones VA23, ARACE Roc Pro, ARACE Phoenix.

| Quantity | Aircraft compared | Average delta | Average size of delta |
| --- | --- | --- | --- |
| Empty mass | 5 | -9% | 21% |
| Takeoff mass | 13 | -13% | 25% |
| Battery | 11 | -45% | 46% |
| Span | 13 | +1% | 16% |
| Wing area | 4 | -3% | 30% |
| Length | 10 | +5% | 28% |
| Stall speed | 6 | -6% | 13% |

## Real aircraft in our flight model

This takes the published size, mass and battery and works out only how long it flies, so it tests drag and efficiency apart from the mass estimate.

| Quantity | Aircraft compared | Average delta | Average size of delta |
| --- | --- | --- | --- |
| Endurance | 12 | +87% | 88% |
| Range | 4 | +59% | 59% |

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
| Endurance (min) | 180 | 163 | -9% |
| Range (km) | 160 | 206 | +29% |

### Mugin EV460

Material: carbon fibre.

Flight: 8 kg payload for 90 min at 21 m/s. [Source](https://www.muginuav.com/product/mugin-ev460-full-electric-carbon-fiber-uav-platform-10kg-payload/)

The shorter end of 1.5 to 2 h, taken as the one with the heaviest payload.

| Our design | Real | Ours, default battery | Delta | Ours, 275 Wh/kg battery | Delta |
| --- | --- | --- | --- | --- | --- |
| Takeoff mass (kg) | 42.0 | 29.3 | -30% | 24.2 | -42% |
| Battery (Wh) | 2930 | 1223 | -58% | 1020 | -65% |
| Span (m) | 4.60 | 3.94 | -14% | 3.58 | -22% |
| Wing area (m²) | 1.60 | 1.72 | +8% | 1.42 | -11% |
| Length (m) | 2.18 | 2.13 | -2% | 1.93 | -11% |
| Stall speed (m/s) | 18.0 | 14.5 | -20% | 14.5 | -20% |

| Real aircraft in our flight model | Published | Ours | Delta |
| --- | --- | --- | --- |
| Endurance (min) | 90.0 | 199 | +122% |

### Yangda FW250

Material: carbon fibre.

Flight: 2 kg payload for 90 min at 19 m/s. [Source](https://www.yangdaonline.com/yangda-fw-250-fixed-wing-vtol-plane/)

The shorter end of 1.5 to 2.5 h, taken as the one with the heaviest payload.

| Our design | Real | Ours, default battery | Delta | Ours, 275 Wh/kg battery | Delta |
| --- | --- | --- | --- | --- | --- |
| Empty mass (kg) | 5.50 | 6.55 | +19% | 5.81 | +6% |
| Takeoff mass (kg) | 12.0 | 11.2 | -7% | 9.34 | -22% |
| Battery (Wh) | 1465 | 484 | -67% | 422 | -71% |
| Span (m) | 2.50 | 2.44 | -2% | 2.22 | -11% |
| Length (m) | 1.40 | 1.32 | -6% | 1.20 | -14% |
| Stall speed (m/s) | 16.0 | 14.5 | -10% | 14.5 | -9% |

| Real aircraft in our flight model | Published | Ours | Delta |
| --- | --- | --- | --- |
| Endurance (min) | 90.0 | 294 | +227% |

### Yangda Sky Fury

Material: carbon fibre.

Flight: 1.2 kg payload for 108 min at 19 m/s. [Source](https://www.yangdaonline.com/yangda-sky-fury-electric-long-endurance-vtol-drone/)

The shorter end of 1.8 to 2.6 h, taken as the one with the heaviest payload.

| Our design | Real | Ours, default battery | Delta | Ours, 275 Wh/kg battery | Delta |
| --- | --- | --- | --- | --- | --- |
| Empty mass (kg) | 6.50 | none |  | 5.34 | -18% |
| Takeoff mass (kg) | 13.8 | none |  | 8.17 | -41% |
| Battery (Wh) | 1465 | none |  | 449 | -69% |
| Span (m) | 2.51 | none |  | 2.08 | -17% |
| Length (m) | 1.46 | none |  | 1.12 | -23% |
| Stall speed (m/s) | 16.0 | none |  | 14.5 | -10% |

| Real aircraft in our flight model | Published | Ours | Delta |
| --- | --- | --- | --- |
| Endurance (min) | 108 | 242 | +124% |

### Yangda FW320

Material: not published.

Flight: 5 kg payload for 72 min at 19 m/s. [Source](https://www.yangdaonline.com/yangda-fw-320-fixed-wing-vtol-plane/)

The shorter end of 1.2 to 2.6 h, taken as the one with the heaviest payload.

| Our design | Real | Ours, default battery | Delta | Ours, 275 Wh/kg battery | Delta |
| --- | --- | --- | --- | --- | --- |
| Empty mass (kg) | 12.0 | 10.2 | -15% | 8.01 | -33% |
| Takeoff mass (kg) | 23.0 | 18.5 | -19% | 14.9 | -35% |
| Battery (Wh) | 1465 | 603 | -59% | 506 | -65% |
| Span (m) | 3.20 | 3.13 | -2% | 2.80 | -13% |
| Length (m) | 1.20 | 1.69 | +41% | 1.51 | +26% |
| Stall speed (m/s) | 16.0 | 14.5 | -9% | 14.5 | -10% |

| Real aircraft in our flight model | Published | Ours | Delta |
| --- | --- | --- | --- |
| Endurance (min) | 72.0 | 156 | +116% |

### Yangda Sky Whale

Material: not published.

Flight: 10 kg payload for 90 min at 19 m/s. [Source](https://www.yangdaonline.com/yangda-sky-whale-heavy-lift-long-endurance-electric-vtol-drone/)

| Our design | Real | Ours, default battery | Delta | Ours, 275 Wh/kg battery | Delta |
| --- | --- | --- | --- | --- | --- |
| Empty mass (kg) | 18.5 | 16.2 | -13% | 14.1 | -24% |
| Takeoff mass (kg) | 34.0 | 33.2 | -2% | 28.2 | -17% |
| Battery (Wh) | 2930 | 1288 | -56% | 1110 | -62% |
| Span (m) | 3.91 | 4.19 | +7% | 3.86 | -1% |
| Length (m) | 1.93 | 2.26 | +17% | 2.09 | +8% |
| Stall speed (m/s) | 16.0 | 14.5 | -10% | 14.5 | -10% |

| Real aircraft in our flight model | Published | Ours | Delta |
| --- | --- | --- | --- |
| Endurance (min) | 90.0 | 219 | +144% |

### MakeFlyEasy Hero VTOL

Material: EPO foam and carbon fibre.

Flight: 0.6 kg payload for 136 min at 19 m/s. [Source](https://www.3dxr.co.uk/products/make-fly-easy-mfe-hero-2180mm-wingspan-vtol)

| Our design | Real | Ours, default battery | Delta | Ours, 275 Wh/kg battery | Delta |
| --- | --- | --- | --- | --- | --- |
| Takeoff mass (kg) | 6.65 | none |  | 7.26 | +9% |
| Battery (Wh) | 488 | none |  | 510 | +4% |
| Span (m) | 2.18 | none |  | 1.96 | -10% |
| Wing area (m²) | 0.53 | none |  | 0.43 | -20% |
| Stall speed (m/s) | 12.0 | none |  | 14.5 | +21% |

| Real aircraft in our flight model | Published | Ours | Delta |
| --- | --- | --- | --- |
| Endurance (min) | 136 | 144 | +6% |
| Range (km) | 144 | 165 | +14% |

### MakeFlyEasy Striver Mini VTOL

Material: EPO foam and carbon fibre.

Flight: 0.6 kg payload for 107 min at 19 m/s. [Source](https://ardupilot.org/plane/docs/common-makeflyeasy-striver-mini-vtol.html)

| Our design | Real | Ours, default battery | Delta | Ours, 275 Wh/kg battery | Delta |
| --- | --- | --- | --- | --- | --- |
| Takeoff mass (kg) | 6.80 | none |  | 6.43 | -5% |
| Battery (Wh) | 488 | none |  | 373 | -24% |
| Span (m) | 2.10 | none |  | 1.84 | -12% |
| Wing area (m²) | 0.59 | none |  | 0.38 | -36% |
| Length (m) | 1.20 | none |  | 0.99 | -17% |

| Real aircraft in our flight model | Published | Ours | Delta |
| --- | --- | --- | --- |
| Endurance (min) | 107 | 134 | +25% |
| Range (km) | 115 | 153 | +33% |

### MakeFlyEasy Believer

Material: EPO foam.

Flight: 0.67 kg payload for 75 min at 20 m/s. [Source](https://www.3dxr.co.uk/products/make-fly-easy-mfe-believer-kit)

The time is the published 90 km at the published cruise speed.

| Our design | Real | Ours, default battery | Delta | Ours, 275 Wh/kg battery | Delta |
| --- | --- | --- | --- | --- | --- |
| Takeoff mass (kg) | 5.00 | 4.35 | -13% | 3.10 | -38% |
| Battery (Wh) | 488 | 272 | -44% | 203 | -58% |
| Span (m) | 1.96 | 3.14 | +60% | 2.65 | +35% |
| Wing area (m²) | 0.51 | 1.10 | +115% | 0.78 | +53% |
| Length (m) | 1.07 | 2.06 | +93% | 1.74 | +63% |

| Real aircraft in our flight model | Published | Ours | Delta |
| --- | --- | --- | --- |
| Endurance (min) | 75.0 | 194 | +159% |
| Range (km) | 90.0 | 233 | +159% |

### MakeFlyEasy Fighter VTOL

Material: EPO foam and carbon fibre.

Flight: 0.6 kg payload for 147 min at 17 m/s. [Source](https://www.3dxr.co.uk/products/make-fly-easy-mfe-fighter-2430mm-wingspan-vtol)

The time is the published 150 km at the slowest published cruise speed.

| Our design | Real | Ours, default battery | Delta | Ours, 275 Wh/kg battery | Delta |
| --- | --- | --- | --- | --- | --- |
| Span (m) | 2.43 | none |  | none |  |
| Wing area (m²) | 0.72 | none |  | none |  |
| Length (m) | 1.45 | none |  | none |  |
| Stall speed (m/s) | 10.0 | none |  | none |  |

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
| Takeoff mass (kg) | 4.30 | none |  | 6.38 | +48% |
| Battery (Wh) | 429 | none |  | 393 | -8% |
| Span (m) | 1.68 | none |  | 1.84 | +10% |
| Length (m) | 1.18 | none |  | 0.99 | -16% |

| Real aircraft in our flight model | Published | Ours | Delta |
| --- | --- | --- | --- |
| Endurance (min) | 120 | 182 | +51% |

### Foxtech Nimbus VTOL V2

Material: EPO foam.

Flight: 0.8 kg payload for 50 min at 15 m/s. [Source](https://www.foxtechfpv.com/product/fixedwing/2008202-Nimbus-manual-en.pdf)

The time is from sUAS News, for a 10 Ah pack. The maker gives this as the longest flight and does not say with which payload.

| Our design | Real | Ours, default battery | Delta | Ours, 275 Wh/kg battery | Delta |
| --- | --- | --- | --- | --- | --- |
| Empty mass (kg) | 2.85 | 3.73 | +31% | 3.52 | +24% |
| Takeoff mass (kg) | 6.00 | 5.35 | -11% | 4.83 | -19% |
| Battery (Wh) | 222 | 150 | -33% | 140 | -37% |
| Span (m) | 1.80 | 1.68 | -7% | 1.60 | -11% |
| Length (m) | 1.30 | 0.91 | -30% | 0.86 | -34% |

| Real aircraft in our flight model | Published | Ours | Delta |
| --- | --- | --- | --- |
| Endurance (min) | 50.0 | 71.2 | +42% |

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
| Takeoff mass (kg) | 4.50 | 4.56 | +1% | 4.25 | -6% |
| Battery (Wh) | 198 | 116 | -41% | 123 | -38% |
| Span (m) | 1.25 | 1.69 | +35% | 1.63 | +30% |

| Real aircraft in our flight model | Published | Ours | Delta |
| --- | --- | --- | --- |
| Endurance (min) | 49.0 | 65.3 | +33% |

### AeroVironment Puma 3 AE

Material: not published.

Flight: 1.8 kg payload for 180 min at 13.1 m/s. [Source](https://www.avinc.com/wp-content/uploads/2026/03/2025_Puma3AE_Datasheet_250707_v08.pdf)

The maker gives this time for its standard sensor and does not give the mass of that sensor. The 4 lb payload limit is used here.

| Our design | Real | Ours, default battery | Delta | Ours, 275 Wh/kg battery | Delta |
| --- | --- | --- | --- | --- | --- |
| Takeoff mass (kg) | 7.10 | 7.84 | +10% | 5.90 | -17% |
| Span (m) | 2.80 | 4.22 | +51% | 3.66 | +31% |
| Length (m) | 1.40 | 2.77 | +98% | 2.40 | +71% |
