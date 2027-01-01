# How to write a drone study file for Ostrich

Ostrich is a browser app for the early design of a fixed-wing or VTOL drone. A study is one JSON file. You write the file, a person imports it, and the app does the calculations and draws the aircraft. There is no API and nothing to log in to. Studies stay in the person's browser.

Links here are relative to the site that served this file.

## Steps

1. Ask the person for the mission: what it carries, how far, how long, how high, and how it launches and lands.
2. Pick the closest file under [Existing designs](#existing-designs), or start from the [annotated file](#annotated-file).
3. Change its entries. Follow the rules below.
4. Save it as a .json file without comments and give it to the person.
5. The person opens /drones on this site and drops the file anywhere on the page. It opens on the 3D design.
6. Steps with something missing or wrong are marked in red. Ask the person what they show, correct the file, and give it a new id.

## Rules

1. Every value in choices is text, including numbers: "15", not 15. Use the unit in the comment. Leave out thousands separators and units.
2. Leave out what you do not know. The app marks a missing entry in yellow, or suggests a value with its source and labels it an estimate. Both are better than a guess.
3. If you suggest a value yourself, put it in choices and put its id in provisional. The app shows it as an estimate and calculates nothing from it until the person confirms it. Tell the person where each one came from.
4. Never put a calculated result in the file. Mass, wing area, energy and balance are worked out by the app and have no entry.
5. Give every file a new id. If the browser already holds a study with that id, the import keeps the person's own entries and ignores yours.
6. Spell ids and options exactly as shown. An unknown id is ignored without a message, and an unknown option counts as not chosen.
7. Leave revisions and pins empty and parent null. A saved version whose checksum does not match makes the app refuse the whole file.

## What the app does not work out

- Jet fuel. Energy covers batteries and petrol engines only.
- Energy used in the change between hover and forward flight. A VTOL needs more battery than the result shows.
- Materials. The material entry is a label. Structure is a share of takeoff mass, so a foam or carbon airframe differs only in the structureShare you give it.
- Hover layouts other than four rotors or eight separate lift rotors.
- Stability of the whole aircraft. The static margin counts the wing and tail alone, and the balance limits are worked out from the same two surfaces unless the person gives their own.

## Smallest useful file

The app opens this on Design with a full set of suggested dimensions to confirm.

```json
{
  "format": "ostrich-drone-study",
  "study": {
    "schema": 1,
    "id": "replace-with-a-new-uuid",
    "name": "Hand-launched mapper",
    "createdAt": "2026-12-21T00:00:00.000Z",
    "updatedAt": "2026-12-21T00:00:00.000Z",
    "version": 0,
    "draft": {
      "choices": {
        "launch": "hand",
        "layout": "conventional",
        "role": "survey",
        "profile": "overhead",
        "payloadMass": "0.45"
      },
      "provisional": [],
      "locked": [],
      "parent": null
    },
    "revisions": [],
    "pins": []
  }
}
```

## Annotated file

Every entry the app reads, with what it is, its unit, its limits and when it is needed. Values are from the Standard VTOL survey design. An entry that design does not use is commented out. JSON has no comments, so remove them all before saving.

```jsonc
{
  "format": "ostrich-drone-study",
  "study": {
    "schema": 1,
    // Any text no other study uses, such as a new UUID. See rule 5.
    "id": "replace-with-a-new-uuid",
    // 1 to 80 characters, shown in the list of studies.
    "name": "Standard VTOL survey",
    "createdAt": "2026-12-21T00:00:00.000Z",
    "updatedAt": "2026-12-21T00:00:00.000Z",
    "version": 0,
    "draft": {
      "choices": {
        // ----- Launch and layout. Settle these first, they decide what else is asked -----
        // Launch method. How the aircraft goes from standing still to flying.
        //   hand: Hand launch. Thrown by one person.
        //   catapult: Catapult. Accelerated along a rail.
        //   wheels: Wheeled takeoff. Rolls on landing gear.
        //   vtol: VTOL. Lifts vertically, then cruises.
        "launch": "vtol",
        // Landing method. Needed when launch is catapult, and then only net or parachute. How the aircraft comes to rest. Choose the recovery equipment available at the landing site.
        //   skid: Belly or skid. Slides on the airframe.
        //   wheels: Wheels. Rolls to a stop.
        //   vertical: Vertical. Descends onto a pad.
        //   net: Net. Caught by a net or line.
        //   parachute: Parachute. Descends under canopy.
        // "landing": "skid | wheels | vertical | net | parachute",
        // Aircraft layout. Which lifting surfaces the aircraft has and how they are arranged. Dimensions come later.
        //   flying-wing: Flying wing. One wing, no separate tail.
        //   canard: Canard. Small wing ahead of the main wing.
        //   tandem: Tandem wing. Two wings of similar size, front and rear.
        //   bwb: Blended wing body. Wide centre section that also lifts.
        //   conventional: Conventional. Main wing, body and aft tail.
        "layout": "conventional",
        // Tail. Needed when layout is conventional, and lift is not tail-sitter. What the tail looks like and what carries it. Tail booms leave the end of the body free for a pusher propeller, and are usually heavier than a body that reaches the tail. An inverted U holds the tailplane above the air from the propeller. A V does the work of a tailplane and a fin with two surfaces, but needs their controls mixed. Raymer, Aircraft Design, 6th ed., pages 99 to 101. Gudmundsson, General Aviation Aircraft Design, section 11.3.
        //   body: Tailplane and fin. On the body.
        //   v: V-tail. On the body.
        //   u: U-tail. On two booms, tailplane low.
        //   inverted-u: Inverted U-tail. On two booms, tailplane on top.
        //   inverted-v: Inverted V-tail. On two booms, joined at the top.
        //   leaning: Leaning tails. On two booms, not joined.
        // "tail": "body | v | u | inverted-u | inverted-v | leaning",
        // Vertical lift arrangement. Needed when launch is vtol. What holds the aircraft up before the wing does. VTOL alone does not say this, and each arrangement passes through a different transition to cruise.
        //   separate: Separate lift rotors. Lift rotors stop in cruise.
        //   tilt: Tilting front rotors. The front pair lifts, then tilts to push. The rear pair only lifts.
        //   tail-sitter: Tail-sitter. The whole aircraft pitches over.
        "lift": "separate",
        // Lift booms per side. Needed when launch is vtol and lift is separate. Each boom carries a front and a rear rotor. The outer booms mount under the wing. Only the inner pair continues to a boom-mounted tail.
        //   one: One per side. Four lift rotors.
        //   two: Two per side. Eight lift rotors.
        // "liftBooms": "one | two",
        // Lift motor layout. Needed when launch is vtol and lift is separate or tilt, with one boom per side and no tail on booms. How the four lift motors are spaced, seen from above. X puts them at the corners of a square, so they are as far apart side to side as front to rear. H lets the two distances differ to shorten the booms while keeping the rotors clear. The booms run straight front to rear in both. This sets the spacing only, not which way each propeller turns.
        //   x: X layout. Motors at the corners of a square.
        //   h: H layout. Independent spacing along and across the wing.
        // "liftLayout": "x | h",
        // Lift motor side. Needed when launch is vtol and lift is separate or tilt. Which side of the booms the lift motors sit on. Under the boom the propeller faces down, so its wash leaves without meeting the boom, but the landing gear has to be taller to keep the blades off the ground. Each motor still pushes the aircraft up. Front motors that tilt sit on the end of the boom either way.
        //   above: On top. Propellers face up.
        //   below: Underneath. Propellers face down.
        // "liftSide": "above | below",
        // A real aircraft to size from. Optional. Its published figures become estimates for entries left out.
        //   Use the id of a design listed under Existing designs, or mission to size from the mission alone.
        "referenceAirframe": "decode1",
        // What the airframe is made of, in a few words. Optional. It changes no result.
        //   Such as carbon fibre, fibreglass, Kevlar, composite, EPO foam, EPP foam, balsa and plywood, aluminium. It sets how the aircraft looks in 3D.
        //   To allow for a lighter or heavier airframe, change structureShare.
        "material": "carbon fibre",

        // ----- Mission -----
        // The person's own words. Optional. Kept for reading, never calculated from.
        "brief": "Survey a site 15 km away with a 1 kg camera for 20 minutes and return. Separate lift rotors take off and land vertically.",
        // Mission role. What the flight is for. The role describes the job and does not change the layout.
        //   delivery: Delivery. Carries a load to a site.
        //   survey: Survey. Covers an area with a sensor.
        //   inspection: Inspection. Looks closely at one place.
        //   interceptor: Interceptor. Reaches a moving target quickly.
        //   custom: Custom. Described in the brief.
        "role": "survey",
        // Flight profile. The order of the flight phases. It decides which distances, altitudes and times are asked for next.
        //   return: Out and back. Reach the site, then return to launch.
        //   station-return: Out, stay, back. Work on station before returning.
        //   one-way: One way. Land at the site.
        //   overhead: Stay near launch. Work around the launch point.
        "profile": "station-return",
        // Outbound distance, km (above 0). Needed when profile is return, station-return or one-way. Distance flown over the ground from launch to the site, along the route you expect to fly.
        "outboundKm": "15",
        // Return distance, km (above 0). Needed when profile is return or station-return. Distance flown over the ground from the site back to launch. It can differ from the outbound distance when the route differs.
        "returnKm": "15",
        // Energy for the return. Needed when profile is return or station-return. Whether the energy loaded at launch has to cover both legs.
        //   same: Same pack or tank. One load covers the whole flight.
        //   replenished: Swapped or recharged at the site. Each leg starts full.
        "pack": "same",
        // Where the map starts, as JSON text with name, latitude and longitude. Optional. It changes no result.
        // "mapOrigin": "",

        // ----- Altitude, all in altitudeUnit -----
        // Altitude unit. Optional. Switching converts the heights already entered. One foot is 0.3048 m.
        //   m: m. Metres.
        //   ft: ft. Feet.
        // "altitudeUnit": "m | ft",
        // Launch elevation, m. Height of the launch point above mean sea level. Sea level is 0, and places below it are negative.
        "launchElevation": "0",
        // Maximum altitude, m. The highest the aircraft may fly on this mission. It is a limit, so it does not set the cruise altitude.
        "ceiling": "120",
        // Maximum measured. Local airspace limits are usually given above the ground, and charted ones above sea level.
        //   launch: Above launch. Measured from the launch point.
        //   sea: Above sea level. Measured from mean sea level.
        "ceilingDatum": "launch",
        // Flight altitudes measured. The reference for every level height below.
        //   launch: Above launch. Measured from the launch point.
        //   sea: Above sea level. Measured from mean sea level.
        "cruiseDatum": "launch",
        // Outbound altitude, m. Needed when profile is return, station-return or one-way. The level height held on the way to the site.
        "outboundAltitude": "120",
        // On-station altitude, m. Needed when profile is station-return or overhead. The level height held while working on station.
        "stationAltitude": "120",
        // Return altitude, m. Needed when profile is return or station-return. The level height held on the way back. With the load gone it may differ from the outbound height.
        "returnAltitude": "120",

        // ----- Time, all in timeUnit -----
        // Time unit. Optional. Switching converts the times already entered.
        //   min: min. Minutes.
        //   h: h. Hours.
        // "timeUnit": "min | h",
        // What the time limits. The same two hours is a different requirement in each case. Airborne time and time on station are minimums. A deadline is a maximum.
        //   endurance: Time airborne, at least. From launch to landing.
        //   station: Time on station, at least. Travel to and from the site is extra.
        //   deadline: Whole flight, at most. Landed before the time runs out.
        "timeMeasure": "station",
        // Required time, min (above 0). The time the choice below refers to.
        "requiredTime": "20",
        // Time on station, min (above 0). Needed when profile is station-return and timeMeasure is not station. How long the aircraft works at the site between the outbound and return legs.
        // "stationTime": "min",

        // ----- Payload -----
        // Payload at launch, kg (0 or more). Everything carried for the mission rather than for flying, such as a parcel with its packaging or a camera. Enter 0 to launch empty.
        "payloadMass": "1",
        // What happens to it. The change is taken at the end of the first flight phase. On a flight to a site, that is on arrival.
        //   retain: Kept on board. Comes back unchanged.
        //   deliver: Delivered. Some or all is left.
        //   collect: Collected. More is picked up.
        //   exchange: Exchanged. One load is left and another picked up.
        "payloadEvent": "retain",
        // Mass delivered, kg (above 0). Needed when payloadEvent is deliver or exchange. How much of the launch payload is left at the site. Packaging or a holder that comes back is not delivered.
        // "deliveredMass": "kg",
        // Mass collected, kg (above 0). Needed when payloadEvent is collect or exchange. What the aircraft picks up at the site and carries from then on.
        // "collectedMass": "kg",
        // Length, mm (above 0). Needed when the aircraft carries a load at any point. Longest size along the flight direction, with packaging and any space the load needs around it.
        "payloadLength": "140",
        // Width, mm (above 0). Needed when the aircraft carries a load at any point. Largest size across the span, with packaging.
        "payloadWidth": "90",
        // Height, mm (above 0). Needed when the aircraft carries a load at any point. Largest vertical size, with packaging.
        "payloadHeight": "90",
        // Where it is carried. Needed when the aircraft carries a load at any point. An internal load sets the size of the body. An external one adds drag.
        //   internal: Inside the airframe. In a bay.
        //   belly: Under the body. Out in the airflow.
        //   wing: Under the wings. Half on each side.
        "mount": "internal",

        // ----- Shape. The app can suggest all of these, so leave out what is not known -----
        // Wing outline. Needed when layout is not bwb. Each panel of a half has a taper, sweep and dihedral of its own. A break is where one panel meets the next.
        //   straight: One panel a side. Root to tip.
        //   cranked: Two panels a side. With a break.
        //   three: Three panels a side. With two breaks.
        //   four: Four panels a side. With three breaks.
        "outline": "straight",
        // Wing outline. Needed when layout is bwb. The first panel is the centre body. Each panel has a taper, sweep and dihedral of its own.
        //   cranked: Two panels a side. With a break.
        //   three: Three panels a side. With two breaks.
        //   four: Four panels a side. With three breaks.
        // "blendedOutline": "cranked | three | four",
        // Span, m (above 0). Tip to tip, measured flat as seen from above.
        "span": "2.9483",
        // Root chord, m (above 0). Wing depth from leading to trailing edge on the centreline, including any part hidden by the body.
        "rootChord": "0.3276",
        // Break position, % (above 0, below 100). Needed when outline is cranked, three or four, or layout is bwb. Where the inner panel ends, as a share of the half-span. On a blended wing body this is the edge of the centre body.
        // "breakShare": "%",
        // Break chord, m (above 0). Needed when outline is cranked, three or four, or layout is bwb. Wing depth at the break.
        // "breakChord": "m",
        // Second break position, % (above 0, below 100). Needed when outline is three or four, or layout is bwb and blendedOutline is three or four. Where this break is, as a share of the half-span. It must be farther out than the break before it.
        // "break2Share": "%",
        // Second break chord, m (above 0). Needed when outline is three or four, or layout is bwb and blendedOutline is three or four. Wing depth at the break.
        // "break2Chord": "m",
        // Third break position, % (above 0, below 100). Needed when outline is four, or layout is bwb and blendedOutline is four. Where this break is, as a share of the half-span. It must be farther out than the break before it.
        // "break3Share": "%",
        // Third break chord, m (above 0). Needed when outline is four, or layout is bwb and blendedOutline is four. Wing depth at the break.
        // "break3Chord": "m",
        // Tip chord, m (above 0). Wing depth at the tip.
        //   Usual: 0.4 to 0.5 of the root chord with little sweep, 0.2 to 0.3 when swept.
        //   Source: Raymer, Aircraft Design, 6th ed., section 4.3, taper ratio.
        "tipChord": "0.3276",
        // Leading-edge sweep, degrees (above -90, below 90). Angle of the leading edge behind a line straight out from the side. Negative sweeps forward. With a break, this is the first panel.
        "sweep": "0",
        // Second panel sweep, degrees (above -90, below 90). Needed when outline is cranked, three or four, or layout is bwb. Leading-edge sweep from this break to the next one, or to the tip.
        // "outerSweep": "degrees",
        // Third panel sweep, degrees (above -90, below 90). Needed when outline is three or four, or layout is bwb and blendedOutline is three or four. Leading-edge sweep from this break to the next one, or to the tip.
        // "panel3Sweep": "degrees",
        // Fourth panel sweep, degrees (above -90, below 90). Needed when outline is four, or layout is bwb and blendedOutline is four. Leading-edge sweep from this break to the next one, or to the tip.
        // "panel4Sweep": "degrees",
        // Dihedral, degrees (above -90, below 90). Upward tilt of each half from level. Negative droops the tips. With a break, this is the first panel.
        //   Usual: Unswept: 5 to 7 for a low wing, 0 to 2 for a high one. Swept: 3 to 7 low, -5 to -2 high.
        //   Source: Raymer, Aircraft Design, 6th ed., Table 4.2.
        "dihedral": "2",
        // Second panel dihedral, degrees (above -90, below 90). Needed when outline is cranked, three or four, or layout is bwb. Upward tilt from level of the panel outside this break. Leave it blank to keep the angle of the panel inside it. A different angle bends the spar at the break, so the two parts need an angled joiner there.
        // "outerDihedral": "degrees",
        // Third panel dihedral, degrees (above -90, below 90). Needed when outline is three or four, or layout is bwb and blendedOutline is three or four. Upward tilt from level of the panel outside this break. Leave it blank to keep the angle of the panel inside it. A different angle bends the spar at the break, so the two parts need an angled joiner there.
        // "panel3Dihedral": "degrees",
        // Fourth panel dihedral, degrees (above -90, below 90). Needed when outline is four, or layout is bwb and blendedOutline is four. Upward tilt from level of the panel outside this break. Leave it blank to keep the angle of the panel inside it. A different angle bends the spar at the break, so the two parts need an angled joiner there.
        // "panel4Dihedral": "degrees",
        // Wing tip. Winglets lower the drag that comes with lift, most at low speed and with a short wing. They add skin, weight and bending in the wing, and only the skin is counted here. Set at the wrong angle to the air they save nothing. For tips that lean outwards, use another wing panel with a steep dihedral. Raymer, Aircraft Design, 6th ed., sections 7.8 and 12.6.
        //   plain: Plain. Cut off square.
        //   winglets: Winglets. Upright at each tip.
        // "wingTip": "plain | winglets",
        // Winglet height, m (above 0). Needed when wingTip is winglets. From the wing tip up. It raises the aspect ratio A that sets the drag from lift to A x (1 + height / span)^2, which holds for a well shaped winglet.
        //   Usual: The tip chord of the wing or more.
        //   Source: Raymer, Aircraft Design, 6th ed., section 7.8 and Eq. 12.11.
        // "wingletHeight": "m",
        // Winglet root chord, % (above 0, up to 100). Needed when wingTip is winglets. Depth of the winglet where it meets the wing, as a share of the tip chord. Both end at the same trailing edge.
        //   Usual: 70, which starts it at the thickest part of the wing section.
        //   Source: Raymer, Aircraft Design, 6th ed., Fig. 7.34.
        // "wingletRoot": "%",
        // Winglet tip chord, % (above 0). Needed when wingTip is winglets. Depth at the top of the winglet, as a share of its root chord.
        // "wingletTip": "%",
        // Winglet sweep, degrees (above -90, below 90). Needed when wingTip is winglets. Leading-edge sweep, positive backwards.
        //   Usual: About the same as the wing.
        //   Source: Raymer, Aircraft Design, 6th ed., section 7.8.
        // "wingletSweep": "degrees",
        // Airfoil. Shape of the wing section. Section thickness makes it thicker or thinner and keeps its camber. The tailplane, foreplane and fin use a symmetric NACA 0012 section (12% thickness).
        //   clark-y, or a NACA 4- or 5-digit number such as 4412 or 23112.
        "airfoilDesignation": "clark-y",
        // Section thickness, % (above 0, below 100). Greatest thickness of the wing airfoil as a share of its chord. The wing airfoil is made thicker or thinner to match and keeps its camber. A tandem layout has it on both wings. The tailplane, foreplane, fin and winglets use a symmetric NACA 0012 section (12% thickness).
        "thickness": "15",
        // Body shape. Needed when layout is conventional, canard or tandem. Cross-sections give the body a nose, flat sides and a tail, which packs square equipment better than an ellipse.
        //   sections: Cross-sections. Rounded boxes from nose to tail.
        //   ellipse: One ellipse. Nose to tail.
        "bodyShape": "sections",
        // Body length, m (above 0). Needed when layout is conventional, canard or tandem. Nose to tail of the body, without tail surfaces.
        //   Usual: 6 to 8 body diameters for the least drag around a fixed volume.
        //   Source: Raymer, Aircraft Design, 6th ed., section 6.5, fineness ratio.
        "bodyLength": "1.934475",
        // Body width, m (above 0). Needed when layout is conventional, canard or tandem. At the widest point.
        "bodyWidth": "0.15",
        // Body height, m (above 0). Needed when layout is conventional, canard or tandem. At the tallest point.
        "bodyHeight": "0.2",
        // Nose ahead of wing, m. Needed when layout is conventional, canard or tandem. Distance from the nose back to the wing root leading edge.
        "bodyNose": "0.7081",
        // Cross-sections. Needed when bodyShape is sections. The body cut across at several places from front to back. Each cut is a rectangle with rounded corners. The outside runs smoothly from one to the next.
        //   Text. Cross-sections from front to back, apart by semicolons, each with five numbers in %: distance from the front over body length, width over bodyWidth, height over bodyHeight, corner radius over half the shorter side (0 square, 100 round), and height of its middle above the wing root over bodyHeight. The first is at 0 and the last at 100. One has to reach 100 wide and one 100 high.
        "bodySections": "0 40 40 100 -4; 2 66 66 80 -3; 6 90 90 55 -1; 11 100 100 42 0; 52 100 100 42 0; 60 72 70 50 6; 66 38 32 80 12; 100 34 28 100 12",
        // Tailplane span, m (above 0). Needed when layout is conventional and tail is left out or body. Tip to tip.
        "tailplaneSpan": "0.7974",
        // Tailplane root chord, m (above 0). Needed when layout is conventional and tail is left out or body. At the base.
        "tailplaneRoot": "0.1993",
        // Tailplane tip chord, m (above 0). Needed when layout is conventional and tail is left out or body. At the tip.
        "tailplaneTip": "0.1993",
        // Tailplane sweep, degrees (above -90, below 90). Needed when layout is conventional and tail is left out or body. Leading-edge sweep, positive backwards.
        "tailplaneSweep": "0",
        // Tailplane position, m. Needed when layout is conventional and tail is left out or body. How far its root leading edge is behind the wing root leading edge.
        "tailplanePosition": "1.027075",
        // Foreplane span, m (above 0). Needed when layout is canard. Tip to tip.
        // "foreplaneSpan": "m",
        // Foreplane root chord, m (above 0). Needed when layout is canard. At the base.
        // "foreplaneRoot": "m",
        // Foreplane tip chord, m (above 0). Needed when layout is canard. At the tip.
        // "foreplaneTip": "m",
        // Foreplane sweep, degrees (above -90, below 90). Needed when layout is canard. Leading-edge sweep, positive backwards.
        // "foreplaneSweep": "degrees",
        // Foreplane position, m. Needed when layout is canard. How far its root leading edge is ahead of the wing root leading edge.
        // "foreplanePosition": "m",
        // Front wing span, m (above 0). Needed when layout is tandem. Tip to tip.
        // "frontWingSpan": "m",
        // Front wing root chord, m (above 0). Needed when layout is tandem. At the base.
        // "frontWingRoot": "m",
        // Front wing tip chord, m (above 0). Needed when layout is tandem. At the tip.
        // "frontWingTip": "m",
        // Front wing sweep, degrees (above -90, below 90). Needed when layout is tandem. Leading-edge sweep, positive backwards.
        // "frontWingSweep": "degrees",
        // Front wing position, m. Needed when layout is tandem. How far its root leading edge is ahead of the wing root leading edge.
        // "frontWingPosition": "m",
        // Front wing drop, m. Needed when layout is tandem. How far its root is below the rear wing root. A lower front wing keeps its wake off the rear wing.
        //   Source: Raymer, Aircraft Design, 6th ed., p. 853.
        // "frontWingDrop": "m",
        // Front wing incidence, degrees (-10 or more, up to 10). Needed when layout is tandem. Angle of its chord to the rear wing's, positive nose up. More of it lifts the nose, so cruise needs less elevator.
        // "frontWingIncidence": "degrees",
        // Fin height, m (above 0). Needed when layout is canard, or layout is conventional and tail is left out or body. From the top of the body to the tip.
        "finSpan": "0.586",
        // Fin root chord, m (above 0). Needed when layout is canard, or layout is conventional and tail is left out or body. At the base.
        "finRoot": "0.1953",
        // Fin tip chord, m (above 0). Needed when layout is canard, or layout is conventional and tail is left out or body. At the tip.
        "finTip": "0.1953",
        // Fin sweep, degrees (above -90, below 90). Needed when layout is canard, or layout is conventional and tail is left out or body. Leading-edge sweep, positive backwards.
        "finSweep": "0",
        // Fin position, m. Needed when layout is canard, or layout is conventional and tail is left out or body. How far its root leading edge is behind the wing root leading edge.
        "finPosition": "1.028075",
        // Distance between booms, m (above 0). Needed when tail is u, inverted-u, inverted-v or leaning. From the middle of one boom to the middle of the other. The fins, the tailplane and any lift motors all follow it, so they always line up. It has to leave room for the body and the propeller.
        //   Usual: 1.1 times the propeller diameter or more.
        //   Source: Keane et al., Small Unmanned Fixed-wing Aircraft Design, Tables 11.8 to 11.17.
        // "boomSpacing": "m",
        // Fin height, m (above 0). Needed when tail is u or inverted-u. From the bottom to the top. Both fins are the same.
        // "boomFinSpan": "m",
        // Fin root chord, m (above 0). Needed when tail is u or inverted-u. At the bottom. A tailplane level with the booms takes the chord of the fin there.
        // "boomFinRoot": "m",
        // Fin tip chord, m (above 0). Needed when tail is u or inverted-u. At the top. The tailplane of an inverted U-tail has this chord.
        // "boomFinTip": "m",
        // Fin sweep, degrees (above -90, below 90). Needed when tail is u or inverted-u. Leading-edge sweep, positive backwards.
        // "boomFinSweep": "degrees",
        // Fin position, m. Needed when tail is u or inverted-u. How far its root leading edge is behind the wing root leading edge.
        // "boomFinPosition": "m",
        // Fin below the boom, % (0 or more, below 100). Needed when tail is u or inverted-u. Share of the fin height that reaches below the boom. Leave it blank for a fin that starts at the boom. A longer fin below the boom needs taller landing gear.
        // "boomFinBelow": "%",
        // V-tail span, m (above 0). Needed when tail is v. Tip to tip, measured flat as seen from above.
        // "vTailSpan": "m",
        // V-tail root chord, m (above 0). Needed when tail is v, inverted-v or leaning. On the centreline, where the two halves meet. Leaning tails have it at the top.
        // "vTailRoot": "m",
        // V-tail tip chord, m (above 0). Needed when tail is v, inverted-v or leaning. At the outer end. On an inverted V-tail and on leaning tails this end sits on the boom.
        // "vTailTip": "m",
        // V-tail sweep, degrees (above -90, below 90). Needed when tail is v, inverted-v or leaning. Leading-edge sweep, positive backwards.
        // "vTailSweep": "degrees",
        // V-tail position, m. Needed when tail is v, inverted-v or leaning. How far its root leading edge is behind the wing root leading edge.
        // "vTailPosition": "m",
        // V-tail angle, degrees (above 0, below 90). Needed when tail is v, inverted-v or leaning. Slope of each half from level. A steeper V does more of the work of a fin and less of the work of a tailplane.
        //   Usual: Near 45.
        //   Source: Angle whose tangent is the square root of fin area over tailplane area, Raymer, Aircraft Design, 6th ed., page 160.
        // "vTailAngle": "degrees",
        // Gap between the tails, % (above 0, below 100). Needed when tail is leaning. Space between the tops of the two leaning tails, as a share of the distance between the booms.
        // "vTailGap": "%",

        // ----- Motors, battery and equipment -----
        // Motors used in cruise: 1, 2, 3, 4. Optional, taken as 2, or as 1 when tail is u, inverted-u, inverted-v or leaning. One goes on the body, at the end that engineMount names, and two or more along the wing. A pair can go on the ends of the tail booms, which drivePlace sets. Leave it out when lift is tilt, where the front pair tilts forward and is the motor of hardwareId.
        "motorCount": "1",
        // Motor position. Optional, used when tail is u, inverted-u, inverted-v or leaning, motorCount is 2, propulsionType is battery and lift is not tilt. Where the two cruise motors sit. At the front ends of the booms the propellers pull, and on a vertical takeoff aircraft they turn ahead of the lift rotors. At the rear ends they push behind the tail, which moves the balance point aft. The booms grow to reach them.
        //   wing: Wing. The propellers pull.
        //   front: Front ends of the booms. The propellers pull.
        //   rear: Rear ends of the booms. The propellers push.
        // "drivePlace": "wing | front | rear",
        // Matched motor, propeller, controller and battery, from the table under Power systems.
        //   Ignored when propulsionType is reciprocating.
        //   Leave out to size the battery from its specific energy instead.
        "hardwareId": "at5220-6s-380-18-16000",
        // Cruise power. Optional. What turns the cruise propeller. A petrol engine is chosen on Equipment, and lift rotors stay electric. Jets are sized here only, and Energy does not cover them.
        //   battery: Battery electric. Constant-mass electric sizing (Eqs. 3.52, 3.54).
        //   reciprocating: Piston or turboprop. One petrol engine, named in engineId.
        //   jet: Jet. Fuel-burning jet Breguet sizing (Eqs. 3.33, 3.35).
        // "propulsionType": "battery | reciprocating | jet",
        // Petrol engine that turns the cruise propeller, from the table under Petrol engines. Needed when propulsionType is reciprocating.
        //   Lift rotors stay electric, so lift cannot be tilt.
        // "engineId": "id",
        // Engine installation, kg (above 0). Needed when propulsionType is reciprocating. Mass of the propeller, engine mount, empty fuel tank, fuel lines, throttle servo and ignition battery together. The engine maker does not publish it. Weigh the parts or add up their makers' figures.
        //   Source: Gundlach, Eq. 6.54, and Keane et al., Table 15.1.
        // "engineInstallKg": "kg",
        // BSFC, g/(kW-h) (above 0). Needed when propulsionType is reciprocating. Brake specific fuel consumption: grams of fuel burned per kilowatt-hour of shaft work (1 lb/(hp-h) = 608.3 g/(kW-h)).
        //   Usual: 426 to 608 g/(kW-h) for petrol two-stroke model engines, about 304 for four-strokes.
        //   The app suggests 517.
        //   Source: Gundlach, Designing Unmanned Aircraft Systems, 2012, Table 8.1 and section 8.3.4.
        // "bsfcGKwh": "g/(kW-h)",
        // Engine position. Optional, used when the cruise motors or engine include one on the centreline, and propulsionType is reciprocating or tail is not body. Which end of the body the cruise motor or engine starts at on the drawing. You can still move it. A tail on booms leaves the back of the body free for a pusher.
        //   tractor: Nose (tractor). The propeller pulls.
        //   pusher: Tail (pusher). The propeller pushes.
        // "engineMount": "tractor | pusher",
        // Battery for the lift rotors and electronics when propulsionType is reciprocating, from the table under Batteries. Optional.
        //   Leave out to size it from its specific energy instead.
        // "liftBatteryId": "id",
        // Motor, propeller and controller of each rotor that only lifts, from the table under Lift motors.
        //   Needed when launch is vtol and lift is separate or tilt. Separate lift uses four or eight rotors. Tilt uses this set for the rear two. Its voltage has to match the battery.
        "liftSystemId": "mn5008-340-18-6s",
        // Wings held by. Needed when layout is conventional, canard or tandem. How each wing is fixed to the body, and so what carries its bending across. The wing itself always stops at the skin of the body. Frames leave the body clear for equipment but have to carry all of the bending, so they are usually heavier than a tube straight through. Lift area, span and mean chord still count the wing to the centreline, which is the usual convention.
        //   frames: Fittings on body frames. Nothing passes through the body. Heavier.
        //   tube: One tube through the body. The spar runs through, with a peg behind it.
        //   tubes: Two tubes through the body. Common on small foam aircraft.
        "wingHold": "frames",
        // Parts in each wing. Needed when launch is vtol and lift is separate or tilt, or tail is u, inverted-u, inverted-v or leaning. Two parts are shorter to carry, and to mould or print, and they meet at the lift boom. The joint adds mass and has to pass the bending on. No span is known above which a wing has to be split, so go by your transport case and the size of your mould or printer.
        //   one: One part. Body to tip.
        //   two: An inner and an outer part. They join at the lift boom.
        "wingParts": "two",
        // Boom meets the wing. Needed when launch is vtol and lift is separate or tilt, or tail is u, inverted-u, inverted-v or leaning. A boom inside the wing takes the place of the spar there, so the spar stops on each side of it and a joint piece carries the load around. A boom under the wing leaves the spar whole, and the lift motors sit lower.
        //   between: Between the two parts. Inside a wing-shaped joint piece.
        //   under: Under the wing. Clamped in a saddle.
        "boomMount": "between",
        // Boom material. Needed when launch is vtol and lift is separate or tilt, or tail is u, inverted-u, inverted-v or leaning. What the two tubes that carry the lift motors or the tail are made of. It sets their stiffness, strength and mass.
        //   carbon: Woven carbon fibre. 70 GPa stiffness, 570 MPa strength, 1600 kg/m^3.
        //   composite: Carbon/epoxy laminate (0/+/-45/90). 88 GPa stiffness, 352 MPa strength, 1600 kg/m^3.
        //   aluminium: Aluminium 6061-T6. 68.3 GPa stiffness, 248 MPa strength, 2713 kg/m^3.
        "boomMaterial": "carbon",
        // Boom outside diameter, mm (above 0). Needed when launch is vtol and lift is separate or tilt, or tail is u, inverted-u, inverted-v or leaning. Each tube runs from the front lift motor to the rear one on its side, and on to a tail that stands on booms. Without lift motors it starts at the wing. A wider tube bends far less for the same mass.
        //   Source: Keane et al., Small Unmanned Fixed-wing Aircraft Design, Table 15.1.
        "boomOuter": "25",
        // Boom wall thickness, mm (above 0). Needed when launch is vtol and lift is separate or tilt, or tail is u, inverted-u, inverted-v or leaning. Thickness of the tube wall. Pick a size that is sold, since tubes are rarely made to order.
        //   Usual: 0.75 to 2 mm for carbon tubes on aircraft up to 30 kg.
        //   Source: Keane et al., Small Unmanned Fixed-wing Aircraft Design, section 14.1.
        "boomWall": "1.4",
        // Lift motor lean. Needed when launch is vtol and lift is separate or tilt. Which way the tops of the lift motors lean, seen from the front. A small lean adds thrust in the turning direction, so the aircraft holds its heading better in a hover.
        //   inward: Inward. Towards the fuselage.
        //   outward: Outward. Away from the fuselage.
        "equipment.liftTilt.direction": "inward",
        // Lean angle, degrees (0 or more, up to 45). Needed when launch is vtol and lift is separate or tilt. Angle of each lift motor shaft from upright, built into the mount or set with shims.
        //   Usual: 2 to 3 degrees.
        //   The app suggests 2.5.
        //   Source: ArduPilot Plane documentation, QuadPlane yaw authority.
        "equipment.liftTilt.angle": "2.5",
        // Landing gear type. Needed when launch is vtol and lift is separate or tilt. What the aircraft stands on. An electric cruise motor stays off on the ground, so small studs under the body are enough. A petrol engine is started on the ground with its propeller turning, so it needs legs that hold the propeller clear.
        //   studs: Studs. Four under the body.
        //   legs: Bent legs. Two U-shaped plates, front and rear.
        "landingGear": "studs",
        // Cruise propeller stops. Needed when lift is separate, and propulsionType is battery. Where the blades rest when the cruise motor is off. Blades that stop level or fold back stay above the ground. If they can stop at any angle, the landing gear has to be taller than their reach.
        //   clear: Level or folded. Held level by the controller, or a folding propeller.
        //   any: At any angle. A blade can point down.
        "propellerStop": "clear",
        // Ground clearance, mm (above 0). Needed when launch is vtol and lift is separate or tilt. Space left under the lowest point after the legs have bent. Allow for the grass and uneven ground where you land. No published figure for small unmanned aircraft was found, so none is suggested. The 7 inch propeller rule in 14 CFR 23.925 is for crewed aircraft.
        "gearClearance": "30",
        // Touchdown speed, m/s (above 0). Needed when launch is vtol and lift is separate or tilt, and landingGear is legs. Downward speed the legs have to stop. The rotors are taken to carry the weight until the legs have bent.
        //   Usual: 0.5 m/s for ArduPilot's final descent. 1 to 1.5 m/s counts as a hard landing.
        //   Source: Raymer, Aircraft Design: A Conceptual Approach, 6th ed., p. 355.
        // "touchdownSpeed": "m/s",
        // Leg angle, degrees from vertical (above 0, up to 75). Needed when launch is vtol and lift is separate or tilt, and landingGear is legs. How far each leg leans outwards. A larger angle gives a wider stance and a softer leg.
        //   Usual: 32 to 36 degrees on bent carbon legs sold for model aircraft.
        //   The app suggests 34.
        //   Source: 260 Series carbon landing gear, 30 and 70 class, AliExpress item 1005012693160473, read December 2026.
        // "legAngle": "degrees from vertical",
        // Plate width, mm (above 0). Needed when launch is vtol and lift is separate or tilt, and landingGear is legs. Width of the leg plate, measured fore and aft.
        //   Usual: 20 to 25 mm on bent carbon legs sold for small model engines.
        //   The app suggests 22.5.
        //   Source: 260 Series carbon landing gear, 30 and 70 class, AliExpress item 1005012693160473, read December 2026.
        // "legWidth": "mm",
        // Plate thickness, mm (above 0). Needed when launch is vtol and lift is separate or tilt, and landingGear is legs. Thickness of the leg plate. A thicker plate bends less and lowers the stress, but passes a harder landing on to the body.
        // "legThickness": "mm",
        // Plate material. Needed when launch is vtol and lift is separate or tilt, and landingGear is legs. What the bent legs are made of. It sets their stiffness, strength and mass.
        //   carbon: Woven carbon fibre. 70 GPa stiffness, 570 MPa strength, 1600 kg/m^3.
        //   composite: Carbon/epoxy laminate (0/+/-45/90). 88 GPa stiffness, 352 MPa strength, 1600 kg/m^3.
        //   aluminium: Aluminium 6061-T6. 68.3 GPa stiffness, 248 MPa strength, 2713 kg/m^3.
        // "legMaterial": "carbon | composite | aluminium",
        // Spar material. The spar is the tube inside the wing that holds it straight. It sets how far the wing bends and when it breaks.
        //   carbon: Woven carbon fibre. 70 GPa stiffness, 570 MPa strength, 1600 kg/m^3.
        //   composite: Carbon/epoxy laminate (0/+/-45/90). 88 GPa stiffness, 352 MPa strength, 1600 kg/m^3.
        //   aluminium: Aluminium 6061-T6. 68.3 GPa stiffness, 248 MPa strength, 2713 kg/m^3.
        //   none: No tube spar. The wing is held by its skin or by another kind of spar, which is not checked here.
        "sparMaterial": "carbon",
        // Spar section. Needed when sparMaterial is not none. Cross-section shape of the wing spar. Round tubes carry torsion cleanly; box spars resist bending and torsion; I-beams are light in bending but rely on the wing skin for torsion.
        //   tube: Round tube. Off-the-shelf round carbon or aluminium tube.
        //   box: Box spar. Two caps and two shear webs forming a closed torsion cell.
        //   ibeam: I-beam. Two caps and one shear web; skin carries wing torsion.
        // "sparSection": "tube | box | ibeam",
        // Spar outside diameter, mm (above 0). Needed when sparMaterial is not none. One straight tube in each wing, at a quarter of the chord out to the tip. It bends only where the dihedral changes. It begins at the skin of the body when the wings are held by frames, and at the centreline when a tube runs through. It has to fit inside the wing all the way.
        //   Source: Keane et al., Small Unmanned Fixed-wing Aircraft Design, sections 14.1 and 14.2.
        "sparOuter": "20",
        // Spar wall thickness, mm (above 0). Needed when sparMaterial is not none. Thickness of the tube wall. Pick a size that is sold, since tubes are rarely made to order.
        //   Usual: 0.75 to 2 mm for carbon tubes on aircraft up to 30 kg.
        //   Source: Keane et al., Small Unmanned Fixed-wing Aircraft Design, section 14.1.
        "sparWall": "2",
        // Spar width, mm (above 0). Chordwise width of a box or I-beam spar. Leave blank to match the spar height.
        //   Usual: 1 to 2 times the spar height.
        //   Source: Raymer, Aircraft Design, 6th ed., section 14.4.
        // "sparWidth": "mm",
        // 0-degree ply fraction (0 or more, up to 1). Fraction of unidirectional carbon plies running along the span to carry bending.
        //   Usual: 0.55 to 0.75 for spar caps and tubes.
        //   The app suggests 0.65.
        //   Source: Jones, Mechanics of Composite Materials, Ch. 4.
        // "sparPly0": "number",
        // 45-degree ply fraction (0 or more, up to 1). Fraction of plies at +/-45 degrees to carry shear and torsion. Remaining plies lie at 90 degrees.
        //   Usual: 0.20 to 0.40.
        //   The app suggests 0.3.
        //   Source: Jones, Mechanics of Composite Materials, Ch. 4.
        // "sparPly45": "number",
        // Design load factor, g (1 or more). Needed when sparMaterial is not none. How many times its own weight the wing must carry in a turn, a pull-up or a gust. Level flight is 1.
        //   Usual: About 4 for a small drone, and 3.8 at most for manoeuvres under FAR 25.
        //   Source: Keane et al., Small Unmanned Fixed-wing Aircraft Design, section 11.3.
        "loadFactor": "4",
        // Structure mass source. Use the fixed structure mass percentage from Sizing, or close the takeoff mass using the built-up spar, rib, boom, and wetted-skin mass.
        //   share: Mass share. Fixed percentage of loaded mass from Sizing.
        //   builtup: Built-up structure. Close sizing with computed spar, ribs, booms, and skin mass.
        // "structureMassMode": "share | builtup",
        // Rib material. Ribs are the flat plates across the wing that hold its shape and join the skin to the spar. A foam wing needs only a few, where it is joined or where a servo or hinge pulls on it.
        //   birch: Birch plywood. 720 kg/m^3.
        //   nylon: Printed nylon. 930 kg/m^3.
        //   carbon: Woven carbon fibre. 1600 kg/m^3.
        //   composite: Carbon/epoxy laminate (0/+/-45/90). 1600 kg/m^3.
        //   aluminium: Aluminium 6061-T6. 2713 kg/m^3.
        //   none: No ribs. The wing is solid foam or a moulded shell that holds its own shape.
        "ribMaterial": "birch",
        // Rib gap at the body, mm (above 0). Needed when ribMaterial is not none. The widest gap allowed between ribs beside the body, where the wing bends and twists hardest. The gap grows evenly from here to the tip.
        //   Usual: Half span / INT(span / mean chord) for a built-up wing, which is about half the mean chord. A foam wing needs only four or five ribs in each half.
        //   Source: Gudmundsson, General Aviation Aircraft Design, section 6.5, p. 151, and Example 6-4, p. 153. Keane et al., Small Unmanned Fixed-wing Aircraft Design, section 3.4.
        "ribGapBody": "160",
        // Rib gap at the tip, mm (above 0). Needed when ribMaterial is not none. The widest gap allowed between ribs at the wing tip, where the loads are small.
        //   Usual: Half span / INT(span / mean chord) for a built-up wing, which is about half the mean chord. A foam wing needs only four or five ribs in each half.
        //   Source: Gudmundsson, General Aviation Aircraft Design, section 6.5, p. 151, and Example 6-4, p. 153. Keane et al., Small Unmanned Fixed-wing Aircraft Design, section 3.4.
        "ribGapTip": "320",
        // Rib thickness, mm (above 0). Needed when ribMaterial is not none. Thickness of the plate each rib is cut or printed from.
        //   Usual: 3 to 10 mm for laser-cut plywood and 1.5 to 8 mm for printed parts, on aircraft up to 30 kg.
        //   Source: Keane et al., Small Unmanned Fixed-wing Aircraft Design, section 14.1.
        "ribThickness": "3",
        // How the load is drawn: cargo or camera. Optional, taken as cargo.
        // "payloadShape": "cargo | camera",
        // Companion computer. Optional.
        // "equipment.companion.fitted": "yes",
        // Power distribution board. Optional.
        // "equipment.powerboard.fitted": "yes",
        // Position of a part's centre in mm, from the leading edge of the wing root: x backwards, y to the right, z up.
        //   The same three entries exist for battery, payload, computer, gps, receiver, companion, powerboard, systems,
        //   structure, left and right (the servos), motor0 to motor3, esc0 to esc3 and lift0 to lift3. Two booms per side add lift4 to lift7.
        //   With a petrol engine there is engine and fuel in place of motor0 to motor3 and esc0 to esc3.
        //   With lift tilt they are tilt0, tilt1, tiltEsc0, tiltEsc1, lift1 and lift3.
        //   Parts inside a body have no z. They stand on its floor, and electronics placed over another part go on a printed rack above it.
        //   The GPS has no z. It sits on top of the body, or of the wing without one.
        //   A front lift motor has no y. It takes the y of the rear one on its boom: lift1 and lift5 on the left, lift3 and lift7 on the right.
        //   With one boom per side and liftLayout x no lift motor has a y. It is half the front to rear spacing.
        //   With a tail on booms the inner pair takes its spacing from the tail. It is half of boomSpacing.
        //   The landing gear has only an x, in gearFront and gearRear. The rest follows from its height.
        //   A load under the body is payloadBelly, and one under the wings is payloadLeft and payloadRight.
        //   Leave them all out unless the person gave positions. The app suggests a layout to confirm.
        "equipment.battery.x": "60",
        // Size of a part in mm, with .width and .height, for computer, gps, receiver, companion, powerboard, left, right, engine and fuel (the tank).
        //   Leave out to use a named reference product.
        "equipment.computer.length": "84.8",
        // Gap around parts, mm (0 or more). The least space to keep between parts inside the aircraft, and between them and the outer surface. It has to cover the skin, padding, wiring and how far a part can shift. Leave it out to check only that parts do not touch.
        // "equipment.gap": "mm",
        // Sideways CG limit, mm (0 or more). How far the balance point may be from the centreline. The ailerons hold that offset for the whole flight, and the motors on the heavy side carry more in hover. Take it from a roll trim or hover check. Without one, any offset of 1 mm or more is shown for review.
        // "equipment.cgSide": "mm",
        // Camera looks. The lens is taken at the middle of the face that looks out.
        //   down: Down. For mapping in level flight.
        //   forward: Forward. Along the flight direction.
        // "equipment.camera.look": "down | forward",
        // View across the image width, degrees (above 0, below 180). Full angle of view from left to right, from the camera data sheet.
        // "equipment.camera.across": "degrees",
        // View along the image height, degrees (above 0, below 180). Full angle of view, from the camera data sheet. It is measured fore and aft for a camera that looks down, and up and down for one that looks forward.
        // "equipment.camera.along": "degrees",
        // Which way a part comes out of the aircraft: up, down, front or rear. Optional, for battery and each payload part.
        //   Whatever is in its path is reported. Add .openingLength and .openingWidth in mm for a hatch in the top or bottom, or .openingWidth and .openingHeight for one in the front or rear.
        // "equipment.battery.removal": "up | down | front | rear",
        // Foremost balance point allowed, mm behind the leading edge of the wing root. Optional.
        //   Leave out for the limit the app works out. Set it only from a stability analysis. Never estimate it.
        // "cgForwardMm": "mm",
        // Rearmost balance point allowed, in the same way.
        // "cgAftMm": "mm",
        // CG target, % MAC (-1000 or more, up to 200). Where the balance point should sit, as a share of the mean chord from its leading edge. Leave blank for 23% with a tail behind the wing. A flying wing, blended body, canard or tandem has no default, so its limits alone apply.
        // "cgTargetPct": "% MAC",

        // ----- Control surfaces -----
        // Aileron inner span, % (above 0, below 100). Optional. Inboard start of the aileron or elevon as a percentage of half-span. It keeps clear of the lift booms until you set it.
        //   Usual: 55 to 70% of half-span.
        //   The app suggests 62.5.
        //   Source: Sadraey, Aircraft Design, section 12.3.
        // "ctrlAileronInnerPct": "%",
        // Aileron outer span, % (above 0, up to 100). Optional. Outboard end of the aileron or elevon as a percentage of half-span. It keeps clear of the lift booms until you set it.
        //   Usual: 90 to 98% of half-span.
        //   The app suggests 94.
        //   Source: Sadraey, Aircraft Design, section 12.3.
        // "ctrlAileronOuterPct": "%",
        // Aileron chord ratio, % (5 or more, up to 50). Optional. Hinged surface chord over local wing chord.
        //   Usual: 20 to 30% of local chord.
        //   The app suggests 25.
        //   Source: Sadraey, Aircraft Design, Table 12.1.
        // "ctrlAileronChordPct": "%",
        // Max aileron deflection, degrees (above 0, up to 45). Optional. Maximum upward/downward aileron deflection angle.
        //   Usual: 15 to 25degrees.
        //   The app suggests 20.
        //   Source: Sadraey, Aircraft Design, section 12.3.
        // "ctrlAileronMaxDeg": "degrees",
        // Elevator chord ratio, % (10 or more, up to 100). Optional. Hinged elevator or foreplane chord over surface chord (100% for all-moving).
        //   Usual: 30 to 45% (or 100% all-moving).
        //   The app suggests 37.5.
        //   Source: Sadraey, Aircraft Design, section 12.4.
        // "ctrlElevatorChordPct": "%",
        // Rudder lower end, % (0 or more, up to 95). Optional, used when layout is conventional, canard or tandem, and lift is not tail-sitter. Bottom of the rudder as a percentage of the fin height, from its root up. Leave blank to start at the body or the boom.
        //   Usual: The rudder covers 70 to 100% of the fin height.
        //   Source: Sadraey, Aircraft Design (Wiley, 2012), Table 12.3, p. 637.
        // "ctrlRudderLowerPct": "%",
        // Rudder upper end, % (above 0, up to 100). Optional, used when layout is conventional, canard or tandem, and lift is not tail-sitter. Top of the rudder as a percentage of the fin height. Leave blank for 100%, a rudder as tall as the fin.
        //   Usual: The rudder covers 70 to 100% of the fin height.
        //   Source: Sadraey, Aircraft Design (Wiley, 2012), Table 12.3, p. 637. Full height for small drones: Keane et al., Small Unmanned Fixed-wing Aircraft Design, section 13.6.2.
        // "ctrlRudderUpperPct": "%",
        // Rudder chord ratio, % (5 or more, up to 65). Optional, used when layout is conventional, canard or tandem, and lift is not tail-sitter. Rudder chord over the fin chord at the same height.
        //   Usual: 15 to 40% of the fin chord.
        //   The app suggests 27.5.
        //   Source: Sadraey, Aircraft Design (Wiley, 2012), Table 12.3, p. 637. 30% for small drones: Keane et al., section 13.6.2.
        // "ctrlRudderChordPct": "%",
        // Max rudder deflection, degrees (above 0, up to 45). Optional, used when layout is conventional, canard or tandem, and lift is not tail-sitter. The furthest the rudder turns to either side. Leave blank for 30degrees.
        //   Usual: Up to 30degrees each way.
        //   Source: Sadraey, Aircraft Design (Wiley, 2012), Table 12.3, p. 637.
        // "ctrlRudderMaxDeg": "degrees",
        // Crosswind at landing, km/h (above 0, up to 200). Optional, used when layout is conventional, canard or tandem, and lift is not tail-sitter. The strongest wind from the side that the aircraft must land in. The rudder is checked against it. An aircraft that lands vertically needs this only for a landing on the wing. The approach is flown at 1.1 times the stall speed, and the rudder holds the body and fin against the whole sideslip, as in Sadraey Examples 12.2 and 12.6. The check takes K_f1 0.75, K_f2 1.35, side drag 0.6 and fin efficiency 0.96.
        //   Usual: About 0.32 times the stall speed. EASA CS-VLA 233 asks for 10 knots, or 18.5 km/h.
        //   Source: Gudmundsson, General Aviation Aircraft Design, Eq. 23-15, p. 965. Sadraey, section 12.6.2.3, p. 694.
        // "ctrlCrosswindKmh": "km/h",

        // ----- Flight, mass and efficiency -----
        // Cruise airspeed, km/h (above 0). True airspeed held in level flight, on every phase. In still air it is also the speed over the ground.
        "cruiseSpeed": "90",
        // Avionics, kg (0 or more). Autopilot, radio, navigation and wiring. It does not grow with the aircraft.
        "avionicsMass": "1.3",
        // Structure, % (0 or more, below 100). Airframe mass as a share of loaded mass. It is held fixed, so a longer wing does not get heavier here.
        //   The app suggests 25.
        //   Source: Gundlach, Designing Unmanned Aircraft Systems, 2012, Example 3.1.
        "structureShare": "25",
        // Subsystems, % (0 or more, below 100). Actuators, landing gear and similar parts that grow with the aircraft, as a share of loaded mass.
        //   The app suggests 5.
        //   Source: Gundlach, Designing Unmanned Aircraft Systems, 2012, Example 3.1.
        "subsystemsShare": "5",
        // Propulsion, % (0 or more, below 100). Needed when hardwareId and engineId are left out. Motor, controller and propeller as a share of loaded mass, without the battery.
        //   The app suggests 10.
        //   Source: Gundlach, Designing Unmanned Aircraft Systems, 2012, Example 3.2.
        "propulsionShare": "10",
        // Friction coefficient (above 0). Drag that does not come from lift, per unit of wetted area. It covers friction and a usual amount of separation.
        //   Usual: 0.0045 to 0.0055 for light propeller aircraft.
        //   The app suggests 0.005.
        //   Source: Raymer, Aircraft Design, 6th ed., Table 12.3.
        "friction": "0.0055",
        // Oswald efficiency (above 0, up to 1). How close the drag due to lift comes to the least possible for this aspect ratio.
        //   Usual: 0.7 to 0.85.
        //   The app suggests 0.775.
        //   Source: Raymer, Aircraft Design, 6th ed., p. 444.
        "spanEfficiency": "0.8",
        // Battery specific energy, Wh/kg (above 0). Needed when hardwareId is left out, unless liftBatteryId names a battery. Energy stored per kilogram of complete pack, with its casing and wiring. A bare cell stores more.
        //   Usual: 100 to 265.
        //   The app suggests 182.5.
        //   Source: Raymer, Aircraft Design, 6th ed., Table 20.1, p. 748.
        "specificEnergy": "130",
        // Usable charge, % (above 0, up to 100). Share of the stored energy you are willing to draw before the pack counts as empty. Take it from the cell maker's discharge limit.
        "usableShare": "80",
        // Discharge efficiency, % (above 0, up to 100). Share of the drawn energy that reaches the pack terminals rather than heating the pack. Take it from the pack's test data.
        "packEfficiency": "95",
        // Controller efficiency, % (above 0, up to 100). Needed when propulsionType is battery, or lift is separate. Electrical power out of the speed controller over power in.
        //   The app suggests 98.
        //   Source: Raymer, Aircraft Design, 6th ed., p. 756.
        "controllerEfficiency": "98",
        // Motor efficiency, % (above 0, up to 100). Needed when propulsionType is battery, or lift is separate. Shaft power out over electrical power in, at the cruise setting.
        //   The app suggests 95.
        //   Source: Raymer, Aircraft Design, 6th ed., p. 756.
        "motorEfficiency": "95",
        // Propeller efficiency, % (above 0, up to 100). Thrust times airspeed over shaft power, at cruise.
        //   The app suggests 80.
        //   Source: Raymer, Aircraft Design, 6th ed., p. 756.
        "propellerEfficiency": "80",
        // Sustained turn n, g (1 or more). Needed when propulsionType is reciprocating. Average load factor during loiter or banked cruise. Leave blank for 1 g level flight.
        //   Usual: 1.0 level; 1.15 to 1.4 loiter.
        //   Source: Gundlach, Designing Unmanned Aircraft Systems, 2012, p. 70.
        // "sizingLoadFactor": "g",

        // ----- Component drag -----
        // Wing laminar share, % (0 or more, up to 100). Optional. Share of wing chord with laminar boundary layer before transition.
        //   Usual: 15 to 40% for smooth composite or foam UAV wings at Re 100k-500k.
        //   The app suggests 27.5.
        //   Source: Raymer, Aircraft Design, 6th ed., section 12.5.3; Gundlach, section 5.4.
        // "dragWingLaminar": "%",
        // Body laminar share, % (0 or more, up to 100). Optional. Share of fuselage length with laminar flow.
        //   Usual: 5 to 15% for smooth drone fuselages.
        //   The app suggests 10.
        //   Source: Raymer, Aircraft Design, 6th ed., section 12.5.3.
        // "dragBodyLaminar": "%",
        // Leakage and misc, % (0 or more, up to 100). Optional. Allowance for control horns, gaps, antennae, and fasteners on top of component drag.
        //   Usual: 5 to 10% for fixed-wing UAVs.
        //   The app suggests 7.5.
        //   Source: Raymer, Aircraft Design, 6th ed., section 12.5.9.
        // "dragExcrescence": "%",

        // ----- Performance constraints -----
        // Sustained turn load, g (1 or more). Optional. Sustained bank load factor at cruise speed (1 / cos phi).
        //   Usual: 1.15 (30degrees bank) to 1.41 (45degrees bank).
        //   The app suggests 1.28.
        //   Source: Gudmundsson, General Aviation Aircraft Design, Eq. 3-1.
        // "constraintTurnG": "g",
        // Ceiling climb rate, m/s (above 0). Optional. Minimum rate of climb still available at the mission ceiling altitude. Leave blank for 0.5 m/s (~100 fpm).
        //   Usual: 0.5 m/s (100 fpm).
        //   Source: Gudmundsson, General Aviation Aircraft Design, Eq. 3-6.
        // "constraintCeilingRoc": "m/s",

        // ----- Energy -----
        // Climb rate, m/s (above 0). Vertical speed held in every climb, flown at the cruise airspeed. A faster climb needs more power for less time.
        "climbRate": "5",
        // Electronics power, W (0 or more). Average draw of the autopilot, radio, payload and anything else on the main battery, for the whole flight.
        "auxiliaryPower": "43",
        // Headwind, km/h (0 or more). Wind against the aircraft, taken on the way out and on the way back. Enter 0 for still air.
        "headwind": "0",
        // Reserve, % (0 or more, below 100). Share of the usable battery energy that must be left at landing. With a petrol engine the same share of the fuel is kept as well.
        "reserveShare": "10",
        // Battery power limit, W/kg (above 0). Needed when hardwareId is left out, unless liftBatteryId names a battery. The most power the pack can give continuously, per kilogram of pack. From the cell maker: rated continuous current times voltage, over pack mass.
        "packPower": "600",
        // Hover time, s (0 or more). Optional, used when launch is vtol. Time spent in hover for each battery charge, takeoff and landing together. Enter 0 or clear it to leave hover out of the energy budget.
        "hoverTimeS": "24",
        // Hover figure of merit, % (above 0, up to 100). Optional, used when launch is vtol. Ideal hover power over the power the rotor shaft really takes. Used with Hover time and the chosen lift rotors or tail-sitter motors. Small propellers at full throttle on a bench come out lower than the typical range.
        //   Usual: 70 to 80%.
        //   The app suggests 75.
        //   Source: Gundlach, Designing Unmanned Aircraft Systems, Eq. 8.10.
        "hoverFm": "60",
        // Transition time, s (0 or more). Optional, used when launch is vtol. Combined duration of the forward and reverse transitions between hover and wing-borne flight per battery charge. Leave blank if transitions are not yet budgeted.
        //   Usual: 20 to 40 s for both transitions together.
        // "transitionTimeS": "s",
        // 180-degree turns (whole number, 0 or more). Optional. Number of 180-degree banked turns flown on station (for example, 20 survey line reversals). Adds banked turn time and induced-drag energy.
        // "surveyTurns": "number",

        // ----- Flight envelope -----
        // Positive manoeuvre limit, g (1 or more). Optional. Maximum positive manoeuvre load factor.
        //   Usual: 3.8 to 4.4 g for small fixed-wing UAVs.
        //   The app suggests 4.1.
        //   Source: Keane et al., section 11.3; 14 CFR section 23.337.
        // "envLimitG": "g",
        // Negative manoeuvre limit, g (below 0). Optional. Maximum negative manoeuvre load factor.
        //   Usual: -1.5 to -2.0 g.
        //   The app suggests -1.75.
        //   Source: 14 CFR section 23.337(b).
        // "envNegG": "g",
        // Dive speed ratio VD / VC (1.1 or more). Optional. Ratio of design dive speed to cruise speed. FAR 23 uses 1.40.
        //   Usual: 1.25 to 1.40.
        //   The app suggests 1.325.
        //   Source: Raymer, Aircraft Design, 6th ed., section 14.3; 14 CFR section 23.335.
        // "envDiveRatio": "number",
        // Cruise gust speed Ude, m/s (0 or more). Optional. Derived sharp-edged vertical gust velocity at cruise speed VC. FAR 23.333 sets 15.24 m/s, or 50 ft/s.
        //   Usual: 10 to 15.24 m/s.
        //   The app suggests 15.24.
        //   Source: Raymer, 6th ed., section 14.3; 14 CFR section 23.333 & section 23.341.
        // "envGustVc": "m/s",
        // Dive gust speed Ude, m/s (0 or more). Optional. Derived vertical gust velocity at dive speed VD. FAR 23.333 sets 7.62 m/s, or 25 ft/s.
        //   Usual: 5 to 7.62 m/s.
        //   The app suggests 7.62.
        //   Source: Raymer, 6th ed., section 14.3; 14 CFR section 23.333 & section 23.341.
        // "envGustVd": "m/s",

        // ----- Evidence -----
        // Maximum lift coefficient (above 0). The most lift the whole wing gives before it stalls, per unit of wing area and dynamic pressure. The area of a canard counts its foreplane too. Take it from tests of your section at this size. A finite wing gives less than its section does.
        "maxLift": "1.3",
        // Launch airspeed, km/h (above 0). Needed when launch is not vtol. Airspeed as the aircraft leaves the hand, the rail or the ground. It has to be safely above the stalling speed.
        // "launchSpeed": "km/h",

        // ----- Cost -----
        // Airframe and materials, USD (0 or more). Optional. Composites, foam, printed parts, spars, fasteners, and fabrication labour for one airframe.
        // "costAirframeUsd": "USD",
        // Forward propulsion, USD (0 or more). Optional. Cruise motors, speed controllers and propellers, or the petrol engine, propeller and tank.
        // "costPropulsionUsd": "USD",
        // VTOL lift system, USD (0 or more). Optional, used when launch is vtol and lift is separate or tilt. Lift motors, controllers, propellers, and booms.
        // "costLiftUsd": "USD",
        // Avionics and links, USD (0 or more). Optional. Autopilot, GPS, telemetry radio, RC receiver, servos, and wiring.
        // "costAvionicsUsd": "USD",
        // Payload / sensor, USD (0 or more). Optional. Camera, lidar, gimbal, or delivery mechanism.
        // "costPayloadUsd": "USD",
        // Battery pack, USD (0 or more). Optional. Replacement price of one flight battery pack.
        // "costBatteryUsd": "USD",
        // Battery cycle life, cycles (above 0). Optional. Useful charge cycles before pack capacity falls below mission reserve (typically 200-400 for LiPo).
        // "costBatteryCycles": "cycles",
        // Petrol price, USD/L (0 or more). Optional, used when propulsionType is reciprocating. Price of a litre of petrol, with the oil mixed into it.
        // "costFuelUsdL": "USD/L",
        // Maintenance and spares, USD/h (0 or more). Optional. Routine inspection, propeller replacement, and airframe upkeep per flight hour.
        // "costMaintenanceUsdHr": "USD/h",
        // Flight hours per year, h/yr (above 0). Optional. Planned annual utilization used to amortize the airframe over its service life.
        // "costAnnualHours": "h/yr",
        // Airframe life, yr (above 0). Optional. Expected operational service life in years.
        // "costLifeYears": "yr",

        // ----- Limits, priorities and search -----
        // Widest span allowed, m (above 0). Needed because the mass model charges nothing for a longer wing. Set it from the launcher, transport or storage.
        "spanLimit": "3.54",
        // Heaviest takeoff allowed, kg (above 0). Optional. From the launcher, the operating rules or who has to lift it. Leave blank for no limit.
        // "massLimit": "kg",
        // Low takeoff mass, 0 to 100. Optional, taken as 0. Mass as it leaves the ground, with payload, battery and fuel.
        "weight.mass": "100",
        // Low energy use, 0 to 100. Optional, taken as 0. Energy taken from the battery over the whole flight. Petrol counts with its full heat of burning, 44.3 MJ/kg.
        "weight.energy": "100",
        // Endurance, 0 to 100. Optional, taken as 0. Judged by average power in flight. The battery is sized to the mission, so a design that draws less power is the one that would stay up longer on the same battery.
        // "weight.power": "0 to 100",
        // Lift-to-drag ratio, 0 to 100. Optional, taken as 0. The lowest value over the flight phases, at the cruise airspeed.
        // "weight.glide": "0 to 100",
        // Compact span, 0 to 100. Optional, taken as 0. Tip to tip.
        // "weight.span": "0 to 100",
        // Method. Optional. Both try the same number of designs between the same bounds. Neither can prove that nothing better exists.
        //   random: Random. Covers the whole range evenly..
        //   evolution: Evolution. Breeds new designs from the better ones found so far..
        "searchMethod": "evolution",
        // How far to look, +/- % (above 0, below 100). Optional. How far each dimension may move from the current design, either way.
        "searchReach": "20",
        // Repeat number (whole number, 0 or more). Optional. The same number on the same design always gives the same search. Change it to try other shapes. Blank counts as 0.
        // "searchSeed": "number",
        // Wing. Optional. Span and chords.
        //   on: On. The search may change it.
        //   off: Off. Kept as it is.
        // "searchGroupWing": "on | off",
        // Tailplane. Optional. Position, span and chords, never with less tail volume than the current design.
        //   on: On. The search may change it.
        //   off: Off. Kept as it is.
        // "searchGroupTail": "on | off",
        // Motor and battery. Optional. Every kit in the catalogue, with the mounting positions held.
        //   on: On. The search may change it.
        //   off: Off. Kept as it is.
        // "searchGroupPropulsion": "on | off",
        // Airfoil. Optional. The sections offered on the design step, with drag and lift from NeuralFoil.
        //   on: On. The search may change it.
        //   off: Off. Kept as it is.
        // "searchGroupAirfoil": "on | off",
      },
      // Ids of entries in choices that you suggested and the person has not agreed to. See rule 3.
      "provisional": [],
      // Ids of entries the app must not change.
      "locked": [],
      "parent": null
    },
    // Saved versions. Each carries a checksum, so leave this empty and let the app fill it.
    "revisions": [],
    "pins": []
  }
}
```

## Exported file

When a person exports a study from Ostrich, the JSON file includes a top-level `derived` object beside `format` and `study`. It holds the drawn airframe, equipment layout, structural sizes, mass breakdown, balance and inertia worked out from `study` at export time. It is output only: Ostrich ignores `derived` when importing a file, so do not write it by hand.

`derived` is `null` until `layout`, wing geometry and `thickness` are resolved. Values are in metres and degrees unless a field name ends in `Mm` or carries its own unit. Coordinates use the wing root leading edge as the origin, with X aft, Y right and Z up. Any figure the person has not confirmed is listed in `derived.estimates` or named in `estimated` on a part or control surface.

| Field | What it holds |
| --- | --- |
| note | States that `derived` is output only and ignored when the file is imported. |
| units | Metres and degrees, except where a name ends in `Mm` or a value carries its own unit. |
| axes | Origin at the wing root leading edge; X points aft, Y right and Z up. |
| terms | Short definitions for `stations`, `sections`, `ribs`, `controls`, `parts` and `airfoils`. |
| estimates | Unconfirmed values used to draw the aircraft (`id`, `label`, `value`, `unit`, `basis`). |
| geometry | Planform geometry of the wing, body, tail surfaces and any winglets, plus `mac`, `areaM2`, `spanM`, `wettedM2` and `thickness`. |
| airfoils | Airfoil section `coordinates` as `[x, z]` chord fractions (upper surface then lower), scaled to thickness. |
| body | Body `sectionShape`, `interpolation`, `noseEnd`, `tailEnd`, `volumeM3`, `wettedM2`, `sections` and 40 interpolated `cuts` in mm, and `tailBoom` (or `null`). |
| wing | `rootLeadingEdgeMm`, `mount` (`high`, `mid` or `low`), `bodySideYMm`, `exposedAreaM2`, `centreSection`, `quarterChordXMm`, `incidenceDeg`, `twistDeg` and `tipShape`. |
| tailplane | Tailplane `rootLeadingEdgeMm`, `rootZMm`, `thicknessShare`, `thicknessMm`, `incidenceDeg`, `twistDeg`, `dihedralDeg` and `tipShape` (or `null`). |
| foreplane | Present on canard layouts with the same fields as `tailplane`. |
| frontWing | Present on tandem layouts with the same fields as `tailplane`. `wing` is then the rear wing. |
| fin | Fin `rootLeadingEdgeMm`, `baseZMm`, `tipZMm`, `footZMm`, `thicknessShare`, `thicknessMm`, `tipShape` and `basis` (or `null`). |
| spar | Wing spar `rightHalf` points in m from its start to the tip, with one more where the dihedral changes, `outerMm`, `wallMm`, `material`, `largestFitMm` and `kg` for both halves (or `null`). |
| ribs | Wing ribs: `formula`, `eachSideY`, `thicknessMm`, `material`, `outline`, `skinAllowanceMm`, `sparHoleMm`, `sparHoleClearanceMm`, `kg` and `boomRibIndexes` (or `null`). |
| frontSpar | Present on tandem layouts, for the front wing, with the same fields as `spar`. |
| frontRibs | Present on tandem layouts, for the front wing, with the same fields as `ribs`. |
| tailRibs | Rib sets for the tailplane, foreplane and fin (`on`, `bothSides`, `places`, `thicknessMm`, `material`, `formula`, `estimated`). |
| controls | `surfaces` (each control surface in neutral with `id`, `on`, `bothSides`, span/chord/hinge/deflection geometry and `estimated`) and `noRudder`. |
| booms | Lift booms: `from`, `to`, `outerMm`, `wallMm`, `material`, `lengthMm`, `fromCentrelineMm`, `fromBodySideMm`, `throughWing`, `throughFrontWing` on tandem layouts, `overhangMm` and `kg`. |
| landingGear | VTOL landing gear: `type`, `groundZMm`, `bellyZMm`, `lowestPoint`, `lowestZMm`, `propellerZMm`, `propellerTurnsOnGround`, `clearanceMm`, `bendMm`, `kg` and `pairs` with `heightMm`, `topHalfWidthMm`, `footHalfWidthMm`, `plate` and `load` (or `null`). |
| parts | Equipment items with `at`, `sizeMm`, `propDiameterMm`, `propPitchMm`, `prop` disc plane/position/side, `pusher`, `tilts`, shape fields, `kg`, `kgBasis`, `kgIncludes`, catalogue product/electrical fields, `estimated` and `basis`. |
| products | Chosen catalogue `name` and `maker` for cruise propulsion, `battery`, and lift propulsion when lift rotors are fitted (or `null` when not chosen). |
| mounts | `cruiseMotor.offsetFromNoseCentreMm` `[y, z]` for a nose-mounted tractor motor, or `null`. |
| clearancesMm | `liftPropeller` minimum horizontal clearances to `wing`, `body` and `tail`, and to `frontWing` on tandem layouts (or `null`). |
| conflicts | Geometric intersections between structural tubes (`between` and `at`). |
| extents | Outer bounding boxes in m for the whole aircraft (`min`, `max`) and the airframe alone (`airframeMin`, `airframeMax`). |
| material | Airframe material label from `choices.material` (or `null`). |
| materialSetsMass | Always `false`; airframe mass comes from `structureShare`, not the material label. |
| materials | Structural material properties used by the spar, booms, ribs and landing gear (`label`, `densityKgM3`, `modulusGpa`, `strengthMpa`, `source`). |
| massKg | `takeoff`, `landing`, `groups` breakdown, `structureKnownKg` and `structureLeftKg` (or `null` before the study evaluates). |
| balance | `cgMm` (`launch` and `landing`), `cgLimitsMm`, `neutralPointXMm`, `staticMarginPct` (`launch` and `landing`) and `tailVolume` (`horizontal` and `vertical`). |
| inertiaKgM2 | Moments and product of inertia about the launch CG: `roll`, `pitch`, `yaw` and `rollYaw` (or `null`). |
| diagnostics | Machine-readable engineering rules report (`schemaVersion`, `missionVerdict`, `canClaimMissionPass`, `counts`, `blockingRuleIds`, `rules` with measurements, severity and provenance, and `summaries`). |
| notModelled | List of airframe, hardware and installation details the app does not model yet. |

## Existing designs

Each file imports as it is. The person can also pick one in the app at /drones/create, under Start from. The first 3 are complete studies with every entry filled in. The rest name a real aircraft in referenceAirframe, and the app fills in its published figures as PROVISIONAL.

| File | Design | What it holds |
| --- | --- | --- |
| [vtol-survey.json](/agents/designs/vtol-survey.json) | Standard VTOL survey | Complete study. 2.95 m span, 1 kg payload, 15 km each way, 20 min on station |
| [tail-sitter-inspection.json](/agents/designs/tail-sitter-inspection.json) | Tail-sitter inspection | Complete study. 2 m span, 0.5 kg payload, 8 km each way, 10 min on station |
| [hand-launched-survey.json](/agents/designs/hand-launched-survey.json) | Hand-launched survey | Complete study. 2.26 m span, 0.45 kg payload, 45 min near launch |
| [decode1.json](/agents/designs/decode1.json) | University of Southampton Decode-1 | 2.95 m span |
| [decode2.json](/agents/designs/decode2.json) | University of Southampton Decode-2 | 3.94 m span |
| [spotter.json](/agents/designs/spotter.json) | University of Southampton SPOTTER | 4.20 m span |
| [mugin-ev350.json](/agents/designs/mugin-ev350.json) | Mugin EV350 | 3.5 m span, 23 kg takeoff, 2 kg payload, up to 3 h |
| [mugin-ev460.json](/agents/designs/mugin-ev460.json) | Mugin EV460 | 4.6 m span, 42 kg takeoff, 8 kg payload, 1.5 to 2 h |
| [yangda-fw250.json](/agents/designs/yangda-fw250.json) | Yangda FW250 | 2.5 m span, 12 kg takeoff, 1.5 to 2.5 h |
| [yangda-sky-fury.json](/agents/designs/yangda-sky-fury.json) | Yangda Sky Fury | 2.506 m span, 13.75 kg takeoff, 1.8 to 2.6 h |
| [yangda-fw320.json](/agents/designs/yangda-fw320.json) | Yangda FW320 | 3.2 m span, 23 kg takeoff, 1.2 to 2.6 h |
| [yangda-fw320-pro.json](/agents/designs/yangda-fw320-pro.json) | Yangda FW320 Pro | 3.2 m span, 24.8 kg takeoff, 1.5 to 2.6 h |
| [yangda-sky-whale-mini.json](/agents/designs/yangda-sky-whale-mini.json) | Yangda Sky Whale Mini | 3.375 m span, 18.5 kg takeoff, 1.7 to 2.5 h |
| [yangda-sky-fury-pro.json](/agents/designs/yangda-sky-fury-pro.json) | Yangda Sky Fury Pro | 3.5 m span, 35 kg takeoff, 10 kg payload, 2.8 h empty |
| [yangda-sky-whale.json](/agents/designs/yangda-sky-whale.json) | Yangda Sky Whale | 3.914 m span, 34 kg takeoff, 1.5 to 2.7 h |
| [yangda-sky-fury-max.json](/agents/designs/yangda-sky-fury-max.json) | Yangda Sky Fury Max | 3.95 m span, 31 kg takeoff, 5 kg payload, 2.8 h empty |
| [yangda-sky-fury-max-hybrid.json](/agents/designs/yangda-sky-fury-max-hybrid.json) | Yangda Sky Fury Max Hybrid | 4.42 m span, 40 kg takeoff, 10 kg payload, 6 h or more empty |
| [mugin-gv293.json](/agents/designs/mugin-gv293.json) | Mugin GV293 | 2.93 m span, 23 kg takeoff, 3 kg payload, up to 5 h |
| [mugin-gv360.json](/agents/designs/mugin-gv360.json) | Mugin GV360 | 3.6 m span, 40 kg takeoff, 6 kg payload, up to 4 h |
| [mugin-gv400.json](/agents/designs/mugin-gv400.json) | Mugin GV400 | 4 m span, 25 kg takeoff, 4 kg payload, up to 5 h |
| [mugin-gv472.json](/agents/designs/mugin-gv472.json) | Mugin GV472 | 4.72 m span, 42 kg takeoff, 8 kg payload, up to 5 h |
| [mugin-gv500.json](/agents/designs/mugin-gv500.json) | Mugin GV500 | 5 m span, 100 kg takeoff, 20 kg payload, up to 5 h |
| [mugin-gv600.json](/agents/designs/mugin-gv600.json) | Mugin GV600 | 6 m span, 110 kg takeoff, 25 kg payload, up to 5 h |
| [foxtech-baby-shark.json](/agents/designs/foxtech-baby-shark.json) | Foxtech Baby Shark 260 | 2.5 m span, 12 kg takeoff |
| [foxtech-great-shark.json](/agents/designs/foxtech-great-shark.json) | Foxtech Great Shark 330 | 3.3 m span, 20 kg takeoff |
| [foxtech-nimbus.json](/agents/designs/foxtech-nimbus.json) | Foxtech Nimbus VTOL V2 | 1.8 m span, 6 kg takeoff, 0.8 kg payload |
| [heewing-t2-cruza.json](/agents/designs/heewing-t2-cruza.json) | HeeWing T2 Cruza VTOL | 1.22 m span, 3.5 kg takeoff |
| [heewing-t1-ranger.json](/agents/designs/heewing-t1-ranger.json) | HeeWing T1 Ranger VTOL | 0.73 m span, 0.75 kg takeoff, up to 35 min |
| [arace-griffin-pro.json](/agents/designs/arace-griffin-pro.json) | ARACE Griffin Pro | 2.13 m span, 8.5 kg takeoff, 1.9 kg payload, up to 2.5 h |
| [arace-roc-pro.json](/agents/designs/arace-roc-pro.json) | ARACE Roc Pro | 3.4 m span, 15 kg takeoff, 3 kg payload, up to 4 h |
| [arace-phoenix.json](/agents/designs/arace-phoenix.json) | ARACE Phoenix | 2.29 m span, 12.5 kg takeoff, 2 kg payload, up to 6 h |
| [mfe-pioneer.json](/agents/designs/mfe-pioneer.json) | MakeFlyEasy Pioneer | 3.2 m span, 24.9 kg takeoff, 5 kg payload |
| [mfe-fighter.json](/agents/designs/mfe-fighter.json) | MakeFlyEasy Fighter VTOL | 2.43 m span, 11.5 kg takeoff, 1.5 kg payload |
| [mfe-hero.json](/agents/designs/mfe-hero.json) | MakeFlyEasy Hero VTOL | 2.18 m span, 7 kg takeoff, 1 kg payload, up to 136 min |
| [mfe-striver-mini.json](/agents/designs/mfe-striver-mini.json) | MakeFlyEasy Striver Mini VTOL | 2.1 m span, 7.5 kg takeoff, 1 kg payload |
| [mfe-believer.json](/agents/designs/mfe-believer.json) | MakeFlyEasy Believer | 1.96 m span, 5.5 kg takeoff |
| [t-drones-va23.json](/agents/designs/t-drones-va23.json) | T-Drones VA23 | 2.3 m span, 12.5 kg takeoff, 2.5 kg payload, up to 4 h |
| [t-drones-va17.json](/agents/designs/t-drones-va17.json) | T-Drones VA17 | 1.68 m span, 4.3 kg takeoff, 0.9 kg payload, up to 2 h |
| [x-uav-talon.json](/agents/designs/x-uav-talon.json) | X-UAV Talon | 1.718 m span, 4 kg takeoff, 1.5 to 3 h |
| [wingtra-one.json](/agents/designs/wingtra-one.json) | WingtraOne GEN II | 1.25 m span, 4.5 kg takeoff, 0.8 kg payload, up to 59 min |
| [aerovironment-quantix.json](/agents/designs/aerovironment-quantix.json) | AeroVironment Quantix Recon | 0.975 m span, 2.27 kg takeoff |
| [shield-ai-v-bat.json](/agents/designs/shield-ai-v-bat.json) | Shield AI V-BAT | 3.8 m span, 75 kg takeoff, 18.1 kg payload, more than 12 h |
| [sensefly-ebee-x.json](/agents/designs/sensefly-ebee-x.json) | senseFly eBee X | 1.16 m span, 1.6 kg takeoff, up to 90 min |
| [aerovironment-raven.json](/agents/designs/aerovironment-raven.json) | AeroVironment Raven RQ-11B | 1.4 m span, 2.2 kg takeoff, 60 to 90 min |
| [aerovironment-puma.json](/agents/designs/aerovironment-puma.json) | AeroVironment Puma 3 AE | 2.8 m span, 7 kg takeoff, up to 3 h |
| [trimble-ux5.json](/agents/designs/trimble-ux5.json) | Trimble UX5 | 1 m span, 2.5 kg takeoff, up to 50 min |
| [eflite-apprentice.json](/agents/designs/eflite-apprentice.json) | E-flite Apprentice STS trainer | 1.5 m span, 2 kg takeoff |

## Fuselages

[fuselages.json](/agents/fuselages.json) holds the bodies of real drones: length, width and height, and the width, height, corner radius and place of each cross-section in millimetres. Each says whether its sizes are published or read from pictures. Nearly all are boxes with rounded corners, not tubes.

To draw a body, pick the aircraft closest in layout and size. Set bodyShape to sections and copy its bodySections. Then set bodyLength, bodyWidth and bodyHeight for the new design. The cross-sections are shares of those three, so the outline stretches to fit.

## Published figures

Figures from the maker or seller linked in each row, for judging whether a new design is reasonable. An estimated wing area is worked out from the takeoff mass and stall speed where both are published, and otherwise from a usual aspect ratio. A dash means not published.

| referenceAirframe | Aircraft | Launch, layout, lift | Span m | Length m | Wing area m^2 | Takeoff kg | Payload kg | Cruise m/s | Stall m/s | Endurance | Material |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| mugin-ev350 | [Mugin EV350](https://www.muginuav.com/product/mugin-ev350-carbon-fiber-full-electric-vtol-uav-platform/) | vtol, conventional, separate | 3.5 | 1.86 | 1 | 23 | 2 | 21 to 24 | 16 | up to 3 h | carbon fibre |
| mugin-ev460 | [Mugin EV460](https://www.muginuav.com/product/mugin-ev460-full-electric-carbon-fiber-uav-platform-10kg-payload/) | vtol, conventional, separate | 4.6 | 2.18 | 1.6 | 42 | 8 | 21 to 24 | 18 | 1.5 to 2 h | carbon fibre |
| yangda-fw250 | [Yangda FW250](https://www.yangdaonline.com/yangda-fw-250-fixed-wing-vtol-plane/) | vtol, conventional, separate | 2.5 | 1.4 | 0.58 estimated | 12 | - | 19 to 25 | 16 | 1.5 to 2.5 h | carbon fibre |
| yangda-sky-fury | [Yangda Sky Fury](https://www.yangdaonline.com/yangda-sky-fury-electric-long-endurance-vtol-drone/) | vtol, conventional, separate | 2.506 | 1.46 | 0.66 estimated | 13.75 | - | 19 to 28 | 16 | 1.8 to 2.6 h | carbon fibre |
| yangda-fw320 | [Yangda FW320](https://www.yangdaonline.com/yangda-fw-320-fixed-wing-vtol-plane/) | vtol, conventional, separate | 3.2 | 1.2 | 1.11 estimated | 23 | - | 19 to 28 | 16 | 1.2 to 2.6 h | - |
| yangda-fw320-pro | [Yangda FW320 Pro](https://www.yangdaonline.com/yangda-fw-320-pro-fixed-wing-vtol-plane/) | vtol, conventional, separate | 3.2 | 1.26 | 1.19 estimated | 24.8 | - | 19 to 28 | 16 | 1.5 to 2.6 h | carbon fibre |
| yangda-sky-whale-mini | [Yangda Sky Whale Mini](https://www.yangdaonline.com/yangda-sky-whale-mini-electric-long-endurance-vtol-drone/) | vtol, conventional, separate | 3.375 | 1.73 | 0.89 estimated | 18.5 | - | 19 to 28 | 16 | 1.7 to 2.5 h | - |
| yangda-sky-fury-pro | [Yangda Sky Fury Pro](https://www.yangdaonline.com/yangda-fw320-pro-vtol-drone-airframe-1788157251913889.html) | vtol, conventional, separate | 3.5 | 1.88 | 1.36 estimated | 35 | 10 | 21 | - | 2.8 h empty | carbon fibre |
| yangda-sky-whale | [Yangda Sky Whale](https://www.yangdaonline.com/yangda-sky-whale-heavy-lift-long-endurance-electric-vtol-drone/) | vtol, conventional, separate | 3.914 | 1.933 | 1.64 estimated | 34 | - | 19 to 28 | 16 | 1.5 to 2.7 h | - |
| yangda-sky-fury-max | [Yangda Sky Fury Max](https://www.yangdaonline.com/yangda-sky-fury-max-vtol-drone-airframe.html) | vtol, conventional, separate | 3.95 | 1.83 | 1.73 estimated | 31 | 5 | 21 | - | 2.8 h empty | carbon fibre |
| yangda-sky-fury-max-hybrid | [Yangda Sky Fury Max Hybrid](https://www.yangdaonline.com/yangda-sky-fury-max-hybrid-vtol-drone-airframe.html), engine in cruise | vtol, conventional, separate | 4.42 | 2.075 | 2.17 estimated | 40 | 10 | 20 | - | 6 h or more empty | - |
| mugin-gv293 | [Mugin GV293](https://www.muginuav.com/product/mugin-2-pro-2930mm-h-tail-full-carbon-fiber-vtol-uav-platform/), engine in cruise | vtol, conventional, separate | 2.93 | 2.021 | 0.97 | 23 | 3 | 21 to 23 | 18 | up to 5 h | carbon fibre |
| mugin-gv360 | [Mugin GV360](https://www.muginuav.com/product/mugin-3-pro-3600mm-carbon-fiber-vtol-uav/), engine in cruise | vtol, conventional, separate | 3.6 | 2.42 | 1.32 | 40 | 6 | 30 to 32 | 24 | up to 4 h | carbon fibre |
| mugin-gv400 | [Mugin GV400](https://www.muginuav.com/product/mugin-4-pro-4000mm-h-tail-full-carbon-fiber-vtol-uav-platform/), engine in cruise | vtol, conventional, separate | 4 | 2.021 | 1.22 | 25 | 4 | 21 to 24 | 18 | up to 5 h | carbon fibre |
| mugin-gv472 | [Mugin GV472](https://www.muginuav.com/product/mugin-4720mm-h-tail-pro-carbon-fiber/), engine in cruise | vtol, conventional, separate | 4.72 | 2.45 | 1.66 | 42 | 8 | 28 to 32 | 24 | up to 5 h | carbon fibre |
| mugin-gv500 | [Mugin GV500](https://www.muginuav.com/product/mugin-5-pro-5000mm-super-large-vtol-uav-platform/), engine in cruise | vtol, conventional, separate | 5 | 3.5 | 2.6 | 100 | 20 | 30 to 35 | 25 | up to 5 h | carbon fibre |
| mugin-gv600 | [Mugin GV600](https://www.muginuav.com/product/mugin-6000mm-extra-large-huge-vtol-uav-platform/), engine in cruise | vtol, conventional, separate | 6 | 3.5 | 3.12 | 110 | 25 | 30 to 35 | 25 | up to 5 h | carbon fibre |
| foxtech-baby-shark | [Foxtech Baby Shark 260](https://store.foxtech.com/baby-shark-260-vtol-new-folding-version) | vtol, conventional, separate | 2.5 | 1.4 | 0.58 estimated | 12 | - | 21 to 22 | 16 | - | composite |
| foxtech-great-shark | [Foxtech Great Shark 330](https://f.foxtech.com/manual/greatshark-manual-240113.pdf) | vtol, conventional, separate | 3.3 | 1.75 | 1.21 estimated | 20 | - | 22 to 23 | - | - | Kevlar |
| foxtech-nimbus | [Foxtech Nimbus VTOL V2](https://www.foxtechfpv.com/product/fixedwing/2008202-Nimbus-manual-en.pdf) | vtol, conventional, tilt | 1.8 | 1.3 | 0.36 estimated | 6 | 0.8 | - | - | - | EPO foam |
| heewing-t2-cruza | [HeeWing T2 Cruza VTOL](https://www.rotorama.com/product/heewing-t2-cruza-vtol-pnp) | vtol, conventional, tilt | 1.22 | 1.11 | 0.17 estimated | 3.5 | - | - | - | - | EPP foam |
| heewing-t1-ranger | [HeeWing T1 Ranger VTOL](https://kiwiquads.co.nz/product/hee-wing-t1-ranger-vtol-fixed-wing-730mm-pnp) | vtol, conventional, tilt | 0.73 | 0.645 | 0.06 estimated | 0.75 | - | - | - | up to 35 min | EPP foam |
| arace-griffin-pro | [ARACE Griffin Pro](https://araceuas.com/griffin-pro/) | vtol, conventional, tilt | 2.13 | - | 0.50 estimated | 8.5 | 1.9 | 15 | - | up to 2.5 h | composite |
| arace-roc-pro | [ARACE Roc Pro](https://araceuas.com/roc-pro/) | vtol, conventional, separate | 3.4 | - | 1.28 estimated | 15 | 3 | 19.4 | - | up to 4 h | composite |
| arace-phoenix | [ARACE Phoenix](https://araceuas.com/phoenix/) | vtol, conventional, tilt | 2.29 | - | 0.58 estimated | 12.5 | 2 | 16 | - | up to 6 h | - |
| mfe-pioneer | [MakeFlyEasy Pioneer](https://www.3dxr.co.uk/products/mfe-pioneer-fixed-wing-vtol-kit) | vtol, conventional, separate | 3.2 | 1.68 | 1 | 24.9 | 5 | 22 | 14 | - | - |
| mfe-fighter | [MakeFlyEasy Fighter VTOL](https://www.3dxr.co.uk/products/make-fly-easy-mfe-fighter-2430mm-wingspan-vtol) | vtol, conventional, separate | 2.43 | 1.45 | 0.725 | 11.5 | 1.5 | 17 to 20 | 10 | - | EPO foam and carbon fibre |
| mfe-hero | [MakeFlyEasy Hero VTOL](https://www.3dxr.co.uk/products/make-fly-easy-mfe-hero-2180mm-wingspan-vtol) | vtol, conventional, separate | 2.18 | - | 0.53 | 7 | 1 | 17 to 22 | 12 | up to 136 min | EPO foam and carbon fibre |
| mfe-striver-mini | [MakeFlyEasy Striver Mini VTOL](https://www.3dxr.co.uk/products/make-fly-easy-mfe-mini-striver-mini-fighter-2100m-wingspan-vtol) | vtol, conventional, separate | 2.1 | 1.2 | 0.59 | 7.5 | 1 | 18 to 21 | - | - | EPO foam and carbon fibre |
| mfe-believer | [MakeFlyEasy Believer](https://www.3dxr.co.uk/products/make-fly-easy-mfe-believer-kit) | hand, conventional | 1.96 | 1.07 | 0.51 | 5.5 | - | 20 | - | - | EPO foam |
| t-drones-va23 | [T-Drones VA23](https://www.3dxr.co.uk/products/t-drones-va23) | vtol, conventional, separate | 2.3 | 1.25 | 0.59 estimated | 12.5 | 2.5 | 18 to 20 | - | up to 4 h | carbon fibre |
| t-drones-va17 | [T-Drones VA17](https://www.3dxr.co.uk/products/t-drones-va17-tilt-rotor-vtol-pnp) | vtol, conventional, tilt | 1.68 | 1.178 | 0.31 estimated | 4.3 | 0.9 | 15 to 18 | - | up to 2 h | carbon fibre and EPP foam |
| x-uav-talon | [X-UAV Talon](https://www.3dxr.co.uk/products/x-uav-talon-full-size-1718mm-v3) | hand, conventional | 1.718 | 1.1 | 0.33 estimated | 4 | - | - | - | 1.5 to 3 h | EPO foam |
| wingtra-one | [WingtraOne GEN II](https://www.korecgroup.com/wp-content/uploads/2023/12/Wingtra-Technical-Specifications.pdf) | vtol, flying-wing, tail-sitter | 1.25 | - | 0.26 estimated | 4.5 | 0.8 | 16 | - | up to 59 min | - |
| aerovironment-quantix | [AeroVironment Quantix Recon](https://www.janes.com/defence-intelligence-insights/defence-news/aerovironment-introduces-quantix-recon-vtol-uav) | vtol, flying-wing, tail-sitter | 0.975 | - | 0.16 estimated | 2.27 | - | - | - | - | - |
| shield-ai-v-bat | [Shield AI V-BAT](https://shield.ai/v-bat/), engine in cruise | vtol, conventional, tail-sitter | 3.8 | 2.9 | 1.60 estimated | 75 | 18.1 | - | - | more than 12 h | - |
| sensefly-ebee-x | [senseFly eBee X](https://ageagle.com/wp-content/uploads/2025/05/eBee-X-2025-brochure-US-LETTER.pdf) | hand, flying-wing | 1.16 | - | 0.22 estimated | 1.6 | - | 11 to 30 | - | up to 90 min | EPP foam |
| aerovironment-raven | [AeroVironment Raven RQ-11B](https://www.avinc.com/solution/raven-b/) | hand, conventional | 1.4 | 0.9 | 0.22 estimated | 2.2 | - | - | - | 60 to 90 min | - |
| aerovironment-puma | [AeroVironment Puma 3 AE](https://www.avinc.com/solution/puma-3-ae/) | hand, conventional | 2.8 | 1.4 | 0.87 estimated | 7 | - | - | - | up to 3 h | - |
| trimble-ux5 | [Trimble UX5](https://delair.aero/wp-content/uploads/2018/01/Delair-datasheet-UX5-WEB-Oct2017vA.pdf) | catapult, flying-wing | 1 | - | 0.17 estimated | 2.5 | - | 22.2 | - | up to 50 min | EPP foam on a carbon frame |
| eflite-apprentice | [E-flite Apprentice STS trainer](https://www.amainhobbies.com/eflite-apprentice-sts-1.5m-rtf-basic-smart-trainer-electric-airplane-1500mm-efl370001/p1465508) | wheels, conventional | 1.5 | 1.08 | 0.25 estimated | 2 | - | - | - | - | - |

### Ranges across the VTOL aircraft with separate lift rotors

Use these to check a design. They are not limits.

| Figure | Range | From |
| --- | --- | --- |
| Takeoff mass over wing area, kg/m^2 | 13 to 38 | 12 with a published wing area |
| Aspect ratio, span^2 over wing area | 7.5 to 13.4 | 12 with a published wing area |
| Overall length over span | 0.37 to 0.70 | 23 aircraft |
| Slowest cruise over stall speed | 1.17 to 1.70 | 18 with both speeds |
| Heaviest payload, % of takeoff mass | 9 to 29 | 17 with a payload that excludes the battery |
| Mass without battery or load, % of takeoff mass | 38 to 59 | 9 with a published empty mass |

## Power systems

For hardwareId. Thrust is on a test stand at full throttle, for one motor.

| hardwareId | Motor, propeller and battery | Battery V | Battery Wh | Battery kg | Thrust kg |
| --- | --- | --- | --- | --- | --- |
| x2820-920-11-3700 | X2820 920 KV, APC 11x5.5E, 4S 3700 mAh | 14.8 | 55 | 0.361 | 2.36 |
| x2820-800-12-3700 | X2820 800 KV, APC 12x6E, 4S 3700 mAh | 14.8 | 55 | 0.361 | 2.24 |
| x2820-920-12-3700 | X2820 920 KV, APC 12x6E, 4S 3700 mAh | 14.8 | 55 | 0.361 | 2.86 |
| x2820-920-11-5200 | X2820 920 KV, APC 11x5.5E, 4S 5200 mAh | 14.8 | 77 | 0.4365 | 2.36 |
| x2820-800-12-5200 | X2820 800 KV, APC 12x6E, 4S 5200 mAh | 14.8 | 77 | 0.4365 | 2.24 |
| x2820-920-12-5200 | X2820 920 KV, APC 12x6E, 4S 5200 mAh | 14.8 | 77 | 0.4365 | 2.86 |
| x2820-920-11-16000 | X2820 920 KV, APC 11x5.5E, 4S 16000 mAh | 14.8 | 237 | 1.59 | 2.36 |
| x2820-800-12-16000 | X2820 800 KV, APC 12x6E, 4S 16000 mAh | 14.8 | 237 | 1.59 | 2.24 |
| x2820-920-12-16000 | X2820 920 KV, APC 12x6E, 4S 16000 mAh | 14.8 | 237 | 1.59 | 2.86 |
| x2820-920-11-16000-1s2p | X2820 920 KV, APC 11x5.5E, 4S 32000 mAh (2 x 4S 16000 mAh in parallel) | 14.8 | 474 | 2.702 | 2.36 |
| x2820-800-12-16000-1s2p | X2820 800 KV, APC 12x6E, 4S 32000 mAh (2 x 4S 16000 mAh in parallel) | 14.8 | 474 | 2.702 | 2.24 |
| x2820-920-12-16000-1s2p | X2820 920 KV, APC 12x6E, 4S 32000 mAh (2 x 4S 16000 mAh in parallel) | 14.8 | 474 | 2.702 | 2.86 |
| at5220-6s-380-18-16000 | AT5220-A 380 KV, APC 18x8E, 6S 16000 mAh | 22.2 | 355 | 1.988 | 6.73 |
| at5220-6s-380-18-30000 | AT5220-A 380 KV, APC 18x8E, 6S 30000 mAh | 22.2 | 666 | 3.505 | 6.73 |
| at5220-6s-380-18-30000-1s2p | AT5220-A 380 KV, APC 18x8E, 6S 60000 mAh (2 x 6S 30000 mAh in parallel) | 22.2 | 1332 | 7.01 | 6.73 |
| at5220-12s-220-18-16000 | AT5220-A 220 KV, APC 18x8E, 12S 16000 mAh | 44.4 | 710 | 4.141 | 8.19 |
| at5220-12s-220-18-22000 | AT5220-A 220 KV, APC 18x8E, 12S 22000 mAh | 44.4 | 977 | 5.8 | 8.19 |
| at5220-12s-220-18-30000-2s1p | AT5220-A 220 KV, APC 18x8E, 12S 30000 mAh (2 x 6S 30000 mAh in series) | 44.4 | 1332 | 7.01 | 8.19 |
| at5220-12s-220-18-22000-1s2p | AT5220-A 220 KV, APC 18x8E, 12S 44000 mAh (2 x 12S 22000 mAh in parallel) | 44.4 | 1954 | 12 | 8.19 |
| at3520-6s-550-14-8000 | AT3520 long shaft 550 KV, APC 14x7E, 6S 8000 mAh | 22.2 | 178 | 1.16 | 4.12 |
| at3520-6s-550-14-8000-1s2p | AT3520 long shaft 550 KV, APC 14x7E, 6S 16000 mAh (2 x 6S 8000 mAh in parallel) | 22.2 | 355 | 2.32 | 4.12 |
| at4130-6s-450-18-8000-1s2p | AT4130 long shaft 450 KV, APC 18x8E, 6S 16000 mAh (2 x 6S 8000 mAh in parallel) | 22.2 | 355 | 2.32 | 7.02 |
| at4130-6s-450-18-30000 | AT4130 long shaft 450 KV, APC 18x8E, 6S 30000 mAh | 22.2 | 666 | 3.505 | 7.02 |
| at4130-6s-450-18-30000-1s2p | AT4130 long shaft 450 KV, APC 18x8E, 6S 60000 mAh (2 x 6S 30000 mAh in parallel) | 22.2 | 1332 | 7.01 | 7.02 |
| at4130-12s-230-16-8000-2s1p | AT4130 long shaft 230 KV, APC 16x8E, 12S 8000 mAh (2 x 6S 8000 mAh in series) | 44.4 | 355 | 2.32 | 6.39 |
| at4130-12s-230-16-30000-2s1p | AT4130 long shaft 230 KV, APC 16x8E, 12S 30000 mAh (2 x 6S 30000 mAh in series) | 44.4 | 1332 | 7.01 | 6.39 |
| at4130-12s-230-16-22000-1s2p | AT4130 long shaft 230 KV, APC 16x8E, 12S 44000 mAh (2 x 12S 22000 mAh in parallel) | 44.4 | 1954 | 12 | 6.39 |
| at7215-12s-200-19-22000 | AT7215 long shaft 200 KV, APC 19x10E, 12S 22000 mAh | 44.4 | 977 | 6 | 10.55 |
| at7215-12s-200-19-30000-2s1p | AT7215 long shaft 200 KV, APC 19x10E, 12S 30000 mAh (2 x 6S 30000 mAh in series) | 44.4 | 1332 | 7.01 | 10.55 |
| at7215-12s-200-19-22000-1s2p | AT7215 long shaft 200 KV, APC 19x10E, 12S 44000 mAh (2 x 12S 22000 mAh in parallel) | 44.4 | 1954 | 12 | 10.55 |
| at8020-12s-180-24-22000 | AT8020 180 KV, T-MOTOR AMZ 24x10, 12S 22000 mAh | 44.4 | 977 | 6 | 16.89 |
| at8020-12s-180-24-22000-1s2p | AT8020 180 KV, T-MOTOR AMZ 24x10, 12S 44000 mAh (2 x 12S 22000 mAh in parallel) | 44.4 | 1954 | 12 | 16.89 |
| at8025-12s-160-24-22000 | AT8025 160 KV, T-MOTOR AMZ 24x10, 12S 22000 mAh | 44.4 | 977 | 6 | 15.42 |
| at8025-12s-160-24-30000-2s1p | AT8025 160 KV, T-MOTOR AMZ 24x10, 12S 30000 mAh (2 x 6S 30000 mAh in series) | 44.4 | 1332 | 7.01 | 15.42 |
| at8025-12s-160-24-22000-1s2p | AT8025 160 KV, T-MOTOR AMZ 24x10, 12S 44000 mAh (2 x 12S 22000 mAh in parallel) | 44.4 | 1954 | 12 | 15.42 |
| at8025-12s-160-24-22000-1s5p | AT8025 160 KV, T-MOTOR AMZ 24x10, 12S 110000 mAh (5 x 12S 22000 mAh in parallel) | 44.4 | 4884 | 30 | 15.42 |
| at8025-14s-160-23-22000 | AT8025 160 KV, T-MOTOR AMZ 23x10, 14S 22000 mAh | 51.8 | 1140 | 7 | 17.77 |
| at8025-14s-160-23-22000-1s2p | AT8025 160 KV, T-MOTOR AMZ 23x10, 14S 44000 mAh (2 x 14S 22000 mAh in parallel) | 51.8 | 2279 | 14 | 17.77 |
| at8025-14s-160-23-22000-1s5p | AT8025 160 KV, T-MOTOR AMZ 23x10, 14S 110000 mAh (5 x 14S 22000 mAh in parallel) | 51.8 | 5698 | 35 | 17.77 |

## Petrol engines

For engineId. The weight covers the engine, exhaust and ignition. The makers do not publish fuel consumption, so ask the person for bsfcGKwh.

| engineId | Engine | Rated W | At rpm | Weight kg | Propellers, inch |
| --- | --- | --- | --- | --- | --- |
| dle20ra | DLE20RA | 1839 | 9000 | 0.88 | 14x10, 15x8, 16x6, 17x6 |
| dle30 | DLE30 | 2721 | 8500 | 1.11 | 18x8, 18x10, 19x8, 20x8 |
| dle35ra | DLE35RA | 3016 | 8500 | 1.19 | 18x10, 19x8, 20x8, 20x10 |
| dle40 | DLE40 | 3530 | 8500 | 1.45 | 19x8, 19x10, 20x8, 20x10 |
| dle55ra | DLE55RA | 4045 | 8500 | 1.62 | 22x8, 22x10, 23x8, 23x10 |
| dle61 | DLE61 | 4413 | 7500 | 1.66 | 22x10, 23x8, 23x10, 24x8 |
| dle60 | DLE60 | 5149 | 8500 | 1.95 | 22x10, 23x8, 23x10, 24x8 |
| dle65 | DLE65 | 4781 | 7500 | 1.75 | 23x10, 24x8, 24x9, 24x10 |
| dle85 | DLE85 | 6252 | 9000 | 2.33 | 25x10, 26x9, 27x8 |
| dle111 | DLE111 | 8238 | 7500 | 2.84 | 26x12, 27x10, 28x10, 28x12 |
| dle120 | DLE120 | 8826 | 7500 | 2.89 | 26x10, 26x12, 27x10, 28x10 |
| dle130 | DLE130 | 9562 | 8500 | 3.04 | 27x12, 28x10, 28x11, 29x9 |
| dle170 | DLE170 | 10770 | 7500 | 4.28 | 30x12, 32x10 |
| dle222 | DLE222 | 11760 | 7523 | 5.71 | 32x10, 32x12, 34x10 |

## Batteries

For liftBatteryId, with a petrol engine. The voltage has to match the lift motors.

| liftBatteryId | Battery | V | Wh | Weight kg |
| --- | --- | --- | --- | --- |
| 4s-3700 | Tattu 4S 3700 mAh 45C | 14.8 | 55 | 0.361 |
| 4s-5200 | Tattu 4S 5200 mAh 35C | 14.8 | 77 | 0.4365 |
| 4s-16000 | Tattu 4S 16000 mAh 30C | 14.8 | 237 | 1.59 |
| 4s-16000-1s2p | Tattu 4S 32000 mAh (2 x 4S 16000 mAh in parallel) 30C | 14.8 | 474 | 2.702 |
| 6s-8000 | Tattu 6S 8000 mAh 25C | 22.2 | 178 | 1.16 |
| 6s-16000 | Tattu 6S 16000 mAh 30C | 22.2 | 355 | 1.988 |
| 6s-8000-1s2p | Tattu 6S 16000 mAh (2 x 6S 8000 mAh in parallel) 25C | 22.2 | 355 | 2.32 |
| 6s-30000 | Tattu 6S 30000 mAh 25C | 22.2 | 666 | 3.505 |
| 6s-30000-1s2p | Tattu 6S 60000 mAh (2 x 6S 30000 mAh in parallel) 25C | 22.2 | 1332 | 7.01 |
| 12s-8000-2s1p | Tattu 12S 8000 mAh (2 x 6S 8000 mAh in series) 25C | 44.4 | 355 | 2.32 |
| 12s-16000 | Tattu 12S 16000 mAh 15C | 44.4 | 710 | 4.141 |
| 12s-22000 | Tattu 12S 22000 mAh 25C | 44.4 | 977 | 6 |
| 12s-30000-2s1p | Tattu 12S 30000 mAh (2 x 6S 30000 mAh in series) 25C | 44.4 | 1332 | 7.01 |
| 12s-22000-1s2p | Tattu 12S 44000 mAh (2 x 12S 22000 mAh in parallel) 25C | 44.4 | 1954 | 12 |
| 12s-22000-1s5p | Tattu 12S 110000 mAh (5 x 12S 22000 mAh in parallel) 25C | 44.4 | 4884 | 30 |
| 14s-22000 | Tattu 14S 22000 mAh 25C | 51.8 | 1140 | 7 |
| 14s-22000-1s2p | Tattu 14S 44000 mAh (2 x 14S 22000 mAh in parallel) 25C | 51.8 | 2279 | 14 |
| 14s-22000-1s5p | Tattu 14S 110000 mAh (5 x 14S 22000 mAh in parallel) 25C | 51.8 | 5698 | 35 |

## Lift motors

For liftSystemId. Four are fitted, or eight with two booms per side. Together they have to lift more than the takeoff mass.

| liftSystemId | Motor and propeller | Rotors | Battery V | Thrust per rotor, kg |
| --- | --- | --- | --- | --- |
| mn3508-580-14-4s | MN3508 580 KV, P14x4.8, 4S | 4 or 8 | 14.8 | 1.52 |
| mn4006-380-13-6s | MN4006 380 KV, P13x4.4, 6S | 8 only | 22.2 | 1.63 |
| mn3508-380-15-6s | MN3508 380 KV, P15x5, 6S | 4 or 8 | 22.2 | 1.88 |
| mn4006-380-14-6s | MN4006 380 KV, P14x4.8, 6S | 8 only | 22.2 | 1.98 |
| mn4006-380-15-6s | MN4006 380 KV, P15x5, 6S | 8 only | 22.2 | 2.23 |
| mn5008-340-18-6s | MN5008 340 KV, P18x6.1, 6S | 4 or 8 | 22.2 | 4.21 |
| mn601-170-21-12s | MN601-S 170 KV, P21x6.3, 12S | 4 or 8 | 44.4 | 6.61 |
| vl5009-275-17-12s | VL5009 275 KV, DZ17x6.2, 12S | 4 or 8 | 44.4 | 8.62 |
| u10ii-100-28-12s | U10 II 100 KV, G28x9.2, 12S | 4 or 8 | 44.4 | 8.63 |
| vl6011-180-22-12s | VL6011 180 KV, VZ22x7.4, 12S | 4 or 8 | 44.4 | 10.29 |
| u10ii-100-30-12s | U10 II 100 KV, G30x10.5, 12S | 4 or 8 | 44.4 | 10.60 |
| vl6013-210-22-12s | VL6013 210 KV, VZ22x7.4, 12S | 4 or 8 | 44.4 | 12.89 |
| vl1028-190-29-12s | VL1028 190 KV, VZ29x11, 12S | 4 or 8 | 44.4 | 25.48 |
| vl1032-180-30-12s | VL1032 180 KV, G30x10.5, 12S | 4 or 8 | 44.4 | 29.27 |
| vl1035-150-32-14s | VL1035 150 KV, PL32x11, 14S | 4 or 8 | 51.8 | 33.02 |
| vl1040-150-32-14s | VL1040 150 KV, VZ32x12, 14S | 4 or 8 | 51.8 | 39.30 |
