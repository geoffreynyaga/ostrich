# Ostrich Aircraft and UAS Design Engineering Methods

> Canonical reference for the aircraft and unmanned aerial system (UAS) sizing, aerodynamics, structures, stability, and performance calculations implemented in Ostrich. All equations run locally in the browser alongside 3D geometry generation and verification.

## Platform capabilities and verification

- [General aviation and aircraft workspace](https://ostrich.geoffreynyaga.com/): iterative MTOW sizing, wing loading and powerplant constraint diagrams, stall limits, V-n flight envelopes, NACA airfoil geometry and NeuralFoil viscous polars, component drag build-up, detailed component weights, wing structures, performance, control surfaces, 3D aircraft layout, Vortex Lattice Method (VLM) lift analysis, and longitudinal/lateral flight stability.
- [Fixed-wing and VTOL drone workspace](https://ostrich.geoffreynyaga.com/drones): mission-driven sizing for hand-launched, catapult, runway, and VTOL drones with equipment selection, mass and CG balance, hover sizing, energy balance, V-n envelope, component drag build-up, carbon spar sizing, and VLM aerodynamics.
- [3D aircraft and drone gallery](https://ostrich.geoffreynyaga.com/gallery): completed reference designs with 3D renders, measured specifications, and downloadable JSON files.
- [Drone study JSON guide](https://ostrich.geoffreynyaga.com/agents/drone-study.md): complete schema and example files for generating importable drone studies.

## Standalone browser calculators

- [Aircraft wing loading calculator](https://ostrich.geoffreynyaga.com/calculators/wing-loading): Compute wing loading (W/S) in imperial and metric units, compare against typical aircraft categories, and inspect how wing area changes loading. Formula: `W/S = \frac{W}{S}`. Guide: [How to size an aircraft wing](https://ostrich.geoffreynyaga.com/guides/size-aircraft-wing).
- [Aircraft stall speed calculator](https://ostrich.geoffreynyaga.com/calculators/stall-speed): Compute true and equivalent stall speed from wing loading, maximum lift coefficient, and ISA altitude, with altitude and CLmax curves. Formula: `V_s = \sqrt{\frac{2\,(W/S)}{\rho\,C_{L,\max}}}`. Guide: [How to size an aircraft wing](https://ostrich.geoffreynyaga.com/guides/size-aircraft-wing).
- [Aircraft MTOW calculator](https://ostrich.geoffreynyaga.com/calculators/mtow): Estimate maximum takeoff weight iteratively across Raymer, Gudmundsson, Roskam, and Sadraey methods with payload, fuel, and empty weight breakdown. Formula: `W_0 = \frac{W_{\text{crew}} + W_{\text{payload}}}{1 - W_f/W_0 - W_e/W_0}`. Guide: [How to estimate aircraft maximum takeoff weight](https://ostrich.geoffreynyaga.com/guides/estimate-aircraft-mtow).

## Engineering guides index

- [How to estimate aircraft maximum takeoff weight](https://ostrich.geoffreynyaga.com/guides/estimate-aircraft-mtow) (Aircraft): Estimate maximum takeoff weight from payload, crew, range, and propulsion type before drawing the airframe.
- [How to size an aircraft wing](https://ostrich.geoffreynyaga.com/guides/size-aircraft-wing) (Aircraft): Turn takeoff weight and stall speed into reference wing area, cruise lift coefficient, induced drag factor, and planform chords.
- [How to read an aircraft constraint diagram](https://ostrich.geoffreynyaga.com/guides/read-constraint-diagram) (Aircraft): Identify the feasible design space from stall, takeoff, climb, cruise, turn, and ceiling curves on a wing-loading chart.
- [How to size a fixed-wing UAV battery](https://ostrich.geoffreynyaga.com/guides/size-fixed-wing-uav-battery) (Drones): Calculate battery mass fraction, takeoff mass growth, and phase-by-phase electrical energy for fixed-wing electric drones.
- [How to generate and analyse NACA airfoils](https://ostrich.geoffreynyaga.com/guides/naca-airfoil-analysis) (Aerodynamics): Generate 4-digit and 5-digit NACA coordinates analytically, compute thin-airfoil properties, and inspect viscous 2D polars.
- [Aircraft and UAV V-n diagram: manoeuvre and gust flight envelope](https://ostrich.geoffreynyaga.com/guides/aircraft-vn-diagram) (Structures): Plot the positive and negative manoeuvre boundaries alongside FAR 23 Pratt vertical gust lines to find the governing limit and ultimate structural load factors.
- [Aircraft and UAV component drag build-up (CD,0)](https://ostrich.geoffreynyaga.com/guides/component-drag-buildup) (Aerodynamics): Build zero-lift parasite drag (CD,0) from component wetted areas, Reynolds-dependent skin friction, thickness and fineness form factors, interference factors, and miscellaneous drag.

## How to estimate aircraft maximum takeoff weight

- URL: https://ostrich.geoffreynyaga.com/guides/estimate-aircraft-mtow
- Category: Aircraft
- Summary: Estimate maximum takeoff weight from payload, crew, range, and propulsion type before drawing the airframe.

### What this calculation answers

Maximum takeoff weight (MTOW) is the first number you need in conceptual aircraft design. Before you size a wing, select an engine, or lay out a fuselage, you need a working estimate of how heavy the loaded aircraft will be.

This calculation answers how much total weight is required to carry a given crew, passenger, baggage, and payload load over a design range, accounting for both the fuel burned in flight and the empty airframe weight needed to carry it. Ostrich solves the balance iteratively across four textbook mission-fraction methods (Raymer, Gudmundsson, Roskam, and Sadraey) and reports each result alongside their mean.

### Governing equations

#### Iterative takeoff weight balance

- Description: Takeoff weight equals crew weight plus payload weight divided by one minus the fuel fraction minus the empty-weight fraction
- Formula (TeX): `W_0 = \frac{W_{\text{crew}} + W_{\text{payload}}}{1 - \dfrac{W_f}{W_0} - \dfrac{W_e}{W_0}}`

The numerator is the fixed useful load. In Ostrich, crew weight uses 200 lb per crew member, passenger weight uses 180 lb per passenger plus 50 lb of baggage per passenger, and any additional payload is added directly. Because the empty-weight fraction depends on takeoff weight, the equation is solved iteratively by bisection until both sides converge.

| Symbol (TeX) | Meaning | Units |
| --- | --- | --- |
| `W_0` | Maximum takeoff weight (MTOW) | lbf |
| `W_{\text{crew}}` | Total flight crew weight | lbf |
| `W_{\text{payload}}` | Passengers, baggage, and mission payload weight | lbf |
| `W_f / W_0` | Total mission fuel-weight fraction, including reserve | dimensionless |
| `W_e / W_0` | Empty-weight fraction | dimensionless |

#### Statistical empty-weight fraction

- Description: Empty-weight fraction equals A times takeoff weight to the power C
- Formula (TeX): `\frac{W_e}{W_0} = A\,W_0^{C}`

Historical regressions from Raymer Table 3.1 relate empty-weight fraction to takeoff weight for each aircraft category. Larger aircraft generally have slightly lower empty-weight fractions because the exponent C is negative. For example, Ostrich uses A = 2.36, C = -0.18 for single-engine general aviation, A = 1.51, C = -0.10 for twin-engine general aviation, A = 1.02, C = -0.06 for jet transports, and A = 0.86, C = -0.05 for unpowered sailplanes.

| Symbol (TeX) | Meaning | Units |
| --- | --- | --- |
| `A` | Category regression coefficient (imperial units) | lbf^(-C) |
| `C` | Category regression exponent | dimensionless |

#### Cruise weight fraction (Breguet range equation)

- Description: Cruise weight fraction from the Breguet range equation for propeller and jet aircraft
- Formula (TeX): `\frac{W_4}{W_3} = \exp\!\left(-\frac{R\,c_{\text{bhp}}}{550\,\eta_p\,(L/D)}\right) \quad \text{(propeller)}, \qquad \frac{W_4}{W_3} = \exp\!\left(-\frac{R\,c_t}{V\,0.866\,(L/D)_{\max}}\right) \quad \text{(jet)}`

The cruise segment usually accounts for most of the fuel burned. For propeller aircraft, cruise is evaluated at maximum lift-to-drag ratio using brake specific fuel consumption and propeller efficiency. For jet aircraft, cruise lift-to-drag ratio is taken as 0.866 of maximum lift-to-drag ratio and evaluated with thrust specific fuel consumption and cruise true airspeed. Unpowered sailplanes carry no fuel, so their fuel fraction is zero.

| Symbol (TeX) | Meaning | Units |
| --- | --- | --- |
| `W_4 / W_3` | End-of-cruise weight over start-of-cruise weight | dimensionless |
| `R` | Design range | ft (propeller) or nm (jet) |
| `c_{\text{bhp}}` | Brake specific fuel consumption (lb/hp/hr divided by 3,600) | lb / (hp·s) |
| `\eta_p` | Cruise propeller efficiency | dimensionless |
| `c_t` | Jet thrust specific fuel consumption | 1 / hr |
| `V` | Jet cruise true airspeed | kt |
| `L/D` | Aerodynamic lift-to-drag ratio | dimensionless |

#### Mission fuel fraction with reserve allowance

- Description: Total fuel fraction equals one plus the reserve allowance times one minus the product of mission segment weight fractions
- Formula (TeX): `\frac{W_f}{W_0} = (1 + f_{\text{res}})\left(1 - \prod_i \frac{W_i}{W_{i-1}}\right)`

Non-cruise segments such as engine start, taxi, takeoff, climb, descent, and landing are represented by historical segment weight fractions. Ostrich applies a 5% reserve and trapped-fuel allowance across methods (and 6% for Raymer jet sizing per Raymer Eq. 3.13) so the fuel fraction reflects usable and trapped fuel.

| Symbol (TeX) | Meaning | Units |
| --- | --- | --- |
| `f_{\text{res}}` | Reserve and trapped-fuel allowance fraction | dimensionless |
| `W_i / W_{i-1}` | Individual mission-segment weight fraction | dimensionless |

### Typical design trade-offs

- **Weight growth accelerates near the denominator limit:** When the sum of empty-weight fraction and fuel fraction approaches 1, small additions to payload or range cause large increases in takeoff weight. If no physical solution converges, the mission range is too long for the assumed lift-to-drag ratio, fuel consumption, or propulsion efficiency.
- **Lift-to-drag ratio and propeller efficiency compound over long range:** Because aerodynamic efficiency and propeller efficiency sit inside the exponential of the Breguet equation, improving either one lowers fuel fraction and shrinks the entire airframe. Early estimates assume a baseline L/D until drag buildup and wing geometry refine it.
- **Comparing four textbook methods reveals mission sensitivity:** Raymer, Gudmundsson, Roskam, and Sadraey use slightly different non-cruise segment fractions. Seeing all four intersections on one chart shows how sensitive the takeoff weight is to climb and taxi assumptions before detailed component weights are calculated.

### References

- Daniel P. Raymer, Aircraft Design: A Conceptual Approach (6th ed.), Chapter 3, Tables 3.1–3.4 and Eqs. 3.6, 3.10, and 3.13.
- Snorri Gudmundsson, General Aviation Aircraft Design: Applied Methods and Procedures (2013), Chapter 6.
- Jan Roskam, Airplane Design, Part I (mission segment weight fractions).
- Mohammad H. Sadraey, Aircraft Design: A Systems Engineering Approach, Chapter 4, Eqs. 4.14, 4.16, and 4.18.

### Run in Ostrich

- [Start an aircraft project](https://ostrich.geoffreynyaga.com/projects/create)
- [Open MTOW calculator](https://ostrich.geoffreynyaga.com/calculators/mtow)
- [Browse design gallery](https://ostrich.geoffreynyaga.com/gallery)
- [Start a drone study](https://ostrich.geoffreynyaga.com/drones/create)

## How to size an aircraft wing

- URL: https://ostrich.geoffreynyaga.com/guides/size-aircraft-wing
- Category: Aircraft
- Summary: Turn takeoff weight and stall speed into reference wing area, cruise lift coefficient, induced drag factor, and planform chords.

### What this calculation answers

Once you have an estimated takeoff weight, wing sizing determines how large the wing must be and what shape it should take. The wing has to generate enough lift at low speed to satisfy stall and field-length limits while keeping drag low in cruise.

This calculation answers the reference wing area, required engine power from the chosen design point, mid-cruise lift coefficient, induced drag factor, and basic tapered planform chords that feed directly into airfoil selection, drag buildup, and structural load analysis.

### Governing equations

#### Stall-speed wing-loading limit

- Description: Maximum wing loading for stall equals one half times sea-level air density times maximum lift coefficient times stall speed squared
- Formula (TeX): `\left(\frac{W}{S}\right)_{\text{stall}} = \frac{1}{2}\,\rho_0\,C_{L,\max}\,V_s^2`

A maximum allowable stall speed sets an upper bound on wing loading at sea level. Higher maximum lift coefficient from flaps or a higher-lift section allows a smaller wing for the same stall speed.

| Symbol (TeX) | Meaning | Units |
| --- | --- | --- |
| `W/S` | Wing loading | lb / ft² |
| `\rho_0` | ISA sea-level air density (0.002378) | slug / ft³ |
| `C_{L,\max}` | Maximum wing lift coefficient in landing or clean configuration | dimensionless |
| `V_s` | Target stall speed (1 kt = 1.688 ft/s) | ft / s |

#### Reference wing area and installed power

- Description: Reference wing area equals takeoff weight divided by wing loading, and installed power equals takeoff weight divided by power loading
- Formula (TeX): `S = \frac{W_0}{W/S}, \qquad P = \frac{W_0}{W/P}`

Choosing a feasible design point (W/S, W/P) on the constraint diagram directly fixes both the reference wing area and total required brake horsepower from the design takeoff weight.

| Symbol (TeX) | Meaning | Units |
| --- | --- | --- |
| `S` | Reference wing area | ft² |
| `W_0` | Design takeoff weight | lbf |
| `W/P` | Power loading at the selected design point | lb / hp |
| `P` | Total installed shaft power | hp |

#### Mid-cruise lift coefficient

- Description: Cruise lift coefficient equals two times average cruise weight divided by air density times wing area times cruise speed squared
- Formula (TeX): `C_{L,\text{cruise}} = \frac{2\,\overline{W}_{\text{cruise}}}{\rho\,S\,V_{\text{cruise}}^2}`

The mid-cruise lift coefficient tells you where the wing operates for most of the flight, guiding airfoil selection and root incidence angle. Ostrich computes average cruise weight as the midpoint between start-of-cruise and end-of-cruise weights using ISA air density at cruise altitude.

| Symbol (TeX) | Meaning | Units |
| --- | --- | --- |
| `\overline{W}_{\text{cruise}}` | Average aircraft weight during cruise | lbf |
| `\rho` | Air density at cruise altitude | slug / ft³ |
| `V_{\text{cruise}}` | Cruise true airspeed | ft / s |

#### Induced drag factor and Oswald span efficiency

- Description: Induced drag factor K equals one over pi times Oswald efficiency times aspect ratio, with Raymer straight-wing Oswald efficiency
- Formula (TeX): `K = \frac{1}{\pi\,e\,AR}, \qquad e = 1.78\left(1 - 0.045\,AR^{0.68}\right) - 0.64`

Induced drag depends on aspect ratio (AR = b²/S) and Oswald span efficiency. Before the full wing planform is drawn, Ostrich estimates straight-wing span efficiency from aspect ratio using Raymer Eq. 12.49.

| Symbol (TeX) | Meaning | Units |
| --- | --- | --- |
| `K` | Induced drag factor | dimensionless |
| `AR` | Wing aspect ratio, span squared divided by wing area | dimensionless |
| `e` | Oswald span efficiency factor | dimensionless |

#### Straight-tapered planform chords

- Description: Mean geometric chord equals wing area over span, root chord equals two times mean chord over one plus taper ratio, and tip chord equals taper ratio times root chord
- Formula (TeX): `\bar{c} = \frac{S}{b}, \qquad c_r = \frac{2\,\bar{c}}{1 + \lambda}, \qquad c_t = \lambda\,c_r`

Given wing area, span, and taper ratio, these relations define the root and tip chords of a straight-tapered trapezoidal wing.

| Symbol (TeX) | Meaning | Units |
| --- | --- | --- |
| `\bar{c}` | Mean geometric chord | ft or m |
| `b` | Wingspan | ft or m |
| `\lambda` | Taper ratio (tip chord divided by root chord) | dimensionless |
| `c_r,\; c_t` | Root chord and tip chord | ft or m |

### Typical design trade-offs

- **Wing loading balances stall speed against cruise efficiency:** A higher wing loading produces a smaller, lighter wing with lower wetted area and a smoother ride in gusts, but it raises stall speed and increases the runway length required for takeoff and landing.
- **Aspect ratio trades induced drag against structural weight:** Raising aspect ratio reduces induced drag in climb, loiter, and high-altitude cruise. At the same time, a longer, narrower wing carries higher root bending moments, requires a heavier spar, and offers less internal fuel volume.
- **Taper ratio affects stall progression and weight:** Moderate taper brings the spanwise lift distribution closer to elliptical and reduces outboard structural weight, while very small tip chords lower local Reynolds number and can cause the wingtips to stall before the root.

### References

- Daniel P. Raymer, Aircraft Design: A Conceptual Approach (6th ed.), Table 5.5, Eqs. 12.47 and 12.49, and Appendix B Table B.1.
- Snorri Gudmundsson, General Aviation Aircraft Design: Applied Methods and Procedures (2013), Chapters 3 and 9, and Appendix A Eq. A-4.

### Run in Ostrich

- [Size a wing in Ostrich](https://ostrich.geoffreynyaga.com/projects/create)
- [Open wing loading calculator](https://ostrich.geoffreynyaga.com/calculators/wing-loading)
- [Open stall speed calculator](https://ostrich.geoffreynyaga.com/calculators/stall-speed)
- [Browse design gallery](https://ostrich.geoffreynyaga.com/gallery)
- [Start a drone study](https://ostrich.geoffreynyaga.com/drones/create)

## How to read an aircraft constraint diagram

- URL: https://ostrich.geoffreynyaga.com/guides/read-constraint-diagram
- Category: Aircraft
- Summary: Identify the feasible design space from stall, takeoff, climb, cruise, turn, and ceiling curves on a wing-loading chart.

### What this calculation answers

An aircraft rarely fails because of one requirement in isolation; it fails because two requirements pull the wing and engine in opposite directions. A constraint diagram plots every performance requirement on the same axes so you can see which combinations of wing loading and power or thrust loading satisfy all of them at once.

Reading the diagram tells you which requirement is setting the size of your wing, which requirement is setting the size of your engine, and where the lightest feasible design point sits.

### Governing equations

#### Maximum-speed power loading

- Description: Power loading for maximum speed as a function of wing loading, zero-lift drag, induced drag factor, and altitude density ratio
- Formula (TeX): `\frac{W}{P} = \frac{550\,\eta_{p,\text{cruise}}}{\dfrac{\rho_0\,V_{\max}^3\,C_{D,0}}{2\,(W/S)} + \dfrac{2\,K\,(W/S)}{\rho\,\sigma\,V_{\max}}}`

At low wing loading, parasite drag dominates and limits top speed; at high wing loading, induced drag rises. Each point on this curve gives the highest power loading (least power) that still reaches the target speed.

| Symbol (TeX) | Meaning | Units |
| --- | --- | --- |
| `W/P` | Power loading | lb / hp |
| `V_{\max}` | Target maximum level speed | ft / s |
| `C_{D,0}` | Zero-lift drag coefficient | dimensionless |
| `\sigma` | Density ratio at altitude (rho / rho_0) | dimensionless |

#### Rate-of-climb and service-ceiling power loading

- Description: Power loading for rate of climb and service ceiling as a function of wing loading
- Formula (TeX): `\frac{W}{P} = \frac{\sigma}{\dfrac{ROC}{60\,\eta_{p,\text{climb}}\,550} + \sqrt{\dfrac{2\,(W/S)}{\rho\,\sqrt{3\,C_{D,0}/K}}}\,\dfrac{1.155}{(L/D)_{\max}\,\eta_{p,\text{climb}}\,550}}`

For initial climb at sea level, sigma = 1 and rho = rho_0. For the service ceiling, the same expression is evaluated at the ceiling air density and density ratio with the ceiling climb rate (typically 100 ft/min).

| Symbol (TeX) | Meaning | Units |
| --- | --- | --- |
| `ROC` | Required rate of climb | ft / min |
| `\eta_{p,\text{climb}}` | Climb propeller efficiency | dimensionless |
| `(L/D)_{\max}` | Maximum lift-to-drag ratio | dimensionless |

#### Mission-phase thrust-to-weight constraints

- Description: Thrust-to-weight constraints for constant-velocity level turn, rate of climb, and takeoff ground run
- Formula (TeX): `\begin{aligned} \left(\frac{T}{W}\right)_{\text{turn}} &= q\left(\frac{C_{D,0}}{W/S} + K\left(\frac{n}{q}\right)^2\frac{W}{S}\right) + \frac{P_S}{V} \\[6pt] \left(\frac{T}{W}\right)_{\text{climb}} &= \frac{V_v}{V} + q\,\frac{C_{D,0}}{W/S} + \frac{K}{q}\,\frac{W}{S} \\[6pt] \left(\frac{T}{W}\right)_{\text{TO}} &= \frac{V_{\text{LOF}}^2}{2\,g\,S_G} + q_{\text{LOF}}\,\frac{C_{D,\text{TO}}}{W/S} + \mu\left(1 - \frac{q_{\text{LOF}}\,C_{L,\text{TO}}}{W/S}\right) \end{aligned}`

In Gudmundsson's mission constraint formulation, each flight phase is written directly as a required thrust-to-weight ratio across wing loading. Liftoff dynamic pressure q_LOF is evaluated at V_LOF / sqrt(2), and specific excess power P_S is zero for a steady level turn.

| Symbol (TeX) | Meaning | Units |
| --- | --- | --- |
| `T/W` | Required thrust-to-weight ratio | dimensionless |
| `q` | Dynamic pressure, 1/2 rho V² | lb / ft² |
| `n` | Turn load factor | g |
| `V_v` | Vertical climb speed | ft / s |
| `S_G` | Takeoff ground-run distance | ft |
| `\mu` | Runway rolling friction coefficient | dimensionless |

#### Converting thrust-to-weight to sea-level brake horsepower

- Description: Brake horsepower equals thrust-to-weight times weight times speed over 550 times propeller efficiency, normalized to sea level using the piston power lapse factor
- Formula (TeX): `P = \frac{(T/W)\,W\,V}{550\,\eta_p}, \qquad P_{\text{SL}} = \frac{P}{1.132\,\sigma - 0.132}`

Because naturally aspirated piston engines lose power as air density drops with altitude, Ostrich normalizes altitude power requirements back to sea-level equivalent horsepower so all phases can be compared on one scale.

| Symbol (TeX) | Meaning | Units |
| --- | --- | --- |
| `P` | Required shaft power at flight altitude | hp |
| `P_{\text{SL}}` | Equivalent sea-level rated brake horsepower | hp |

### Typical design trade-offs

- **W/P and T/W diagrams point in opposite vertical directions:** On a power-loading (W/P) diagram, higher values mean less power per pound, so under standard light-aircraft requirements the feasible region sits below all performance curves and to the left of the stall line. On a thrust-to-weight (T/W) diagram, more thrust is upward, so the feasible region sits above the curves.
- **Farthest right and highest on W/P minimizes wing and engine size:** Standing against the stall line at the highest power loading still below every curve gives the smallest wing and smallest engine that meet all requirements. Moving slightly inside the boundary adds margin for weight growth or off-nominal aerodynamics.
- **An empty feasible region signals conflicting requirements:** When no point satisfies every curve simultaneously, the requirements cannot be met with the current aerodynamic assumptions. You either need higher C_L,max (such as stronger flaps), lower drag, higher aspect ratio, or a relaxed speed or runway target.

### References

- Snorri Gudmundsson, General Aviation Aircraft Design: Applied Methods and Procedures (2013), Section 3.2, Eqs. 3-1, 3-2, and 3-6, Fig. 3-5.
- Daniel P. Raymer, Aircraft Design: A Conceptual Approach (6th ed.), Chapter 5.

### Run in Ostrich

- [Plot a constraint diagram in Ostrich](https://ostrich.geoffreynyaga.com/projects/create)
- [Open wing loading calculator](https://ostrich.geoffreynyaga.com/calculators/wing-loading)
- [Open stall speed calculator](https://ostrich.geoffreynyaga.com/calculators/stall-speed)
- [Browse design gallery](https://ostrich.geoffreynyaga.com/gallery)
- [Start a drone study](https://ostrich.geoffreynyaga.com/drones/create)

## How to size a fixed-wing UAV battery

- URL: https://ostrich.geoffreynyaga.com/guides/size-fixed-wing-uav-battery
- Category: Drones
- Summary: Calculate battery mass fraction, takeoff mass growth, and phase-by-phase electrical energy for fixed-wing electric drones.

### What this calculation answers

Battery sizing determines whether an electric fixed-wing UAV can complete its outbound leg, on-station loiter, climb, and return leg while landing with its required reserve—and how heavy the whole aircraft becomes to carry that pack.

Ostrich evaluates this in two linked ways: a first-estimate linear mass-fraction model from Gundlach Chapter 3 to check weight closure and growth sensitivity, followed by a phase-by-phase electrical energy and power budget over the actual drawn airframe.

### Governing equations

#### Electric drivetrain efficiency product

- Description: Total electric propulsion efficiency equals the product of propeller, gearbox, motor, controller, and distribution efficiencies
- Formula (TeX): `\eta_{\text{total}} = \eta_p\,\eta_{\text{gear}}\,\eta_{\text{motor}}\,\eta_{\text{esc}}\,\eta_{\text{dist}}`

Every stage between the battery terminals and aerodynamic thrust loses energy. For direct-drive setups without a gearbox, gearbox efficiency is 1.0.

| Symbol (TeX) | Meaning | Units |
| --- | --- | --- |
| `\eta_p` | Propeller efficiency | dimensionless |
| `\eta_{\text{gear}}` | Gearbox efficiency (1.0 for direct drive) | dimensionless |
| `\eta_{\text{motor}}` | Electric motor efficiency | dimensionless |
| `\eta_{\text{esc}}` | Electronic speed controller efficiency | dimensionless |
| `\eta_{\text{dist}}` | Power distribution efficiency | dimensionless |

#### Battery mass fraction for range or endurance

- Description: Battery mass fraction equals mission distance times gravity divided by specific energy times total drivetrain efficiency times battery efficiency times usable fraction times lift-to-drag ratio
- Formula (TeX): `MF_{\text{batt}} = \frac{R\,g}{e_{\text{batt}}\,\eta_{\text{total}}\,\eta_{\text{batt}}\,f_{\text{usable}}\,(L/D)}`

From Gundlach Eqs. 3.52 and 3.54, an electric aircraft keeps constant mass throughout flight, so battery mass fraction scales linearly with distance R (or with endurance times airspeed, E·V). Specific energy in Wh/kg is multiplied by 3,600 to convert to J/kg.

| Symbol (TeX) | Meaning | Units |
| --- | --- | --- |
| `MF_{\text{batt}}` | Battery mass divided by takeoff mass | dimensionless |
| `R` | Mission distance (or endurance times airspeed) | m |
| `g` | Standard gravity (9.80665) | m / s² |
| `e_{\text{batt}}` | Battery pack specific energy (1 Wh/kg = 3,600 J/kg) | J / kg |
| `\eta_{\text{batt}}` | Pack discharge efficiency | dimensionless |
| `f_{\text{usable}}` | Usable depth-of-discharge fraction | dimensionless |
| `L/D` | Cruise lift-to-drag ratio | dimensionless |

#### Takeoff mass closure and weight escalation factor

- Description: Takeoff mass equals fixed mass divided by one minus the sum of structure, subsystems, propulsion, and battery mass fractions
- Formula (TeX): `W_0 = \frac{W_{\text{fixed}}}{1 - \left(MF_{\text{struct}} + MF_{\text{sub}} + MF_{\text{prop}} + MF_{\text{batt}}\right)}, \qquad \text{WEF} = \frac{1}{1 - \sum MF_i}`

Fixed mass includes payload and avionics. The weight escalation factor (WEF, Gundlach Eq. 3.19) shows how many kilograms of takeoff mass are added for each extra kilogram of fixed payload. If the scaling fractions reach 1.0, the design cannot close.

| Symbol (TeX) | Meaning | Units |
| --- | --- | --- |
| `W_0` | Total takeoff mass | kg |
| `W_{\text{fixed}}` | Payload, avionics, and other fixed equipment mass | kg |
| `MF_{\text{struct}},\; MF_{\text{sub}},\; MF_{\text{prop}}` | Structure, subsystems, and propulsion mass fractions | dimensionless |
| `\text{WEF}` | Weight escalation factor | kg / kg |

#### Phase-by-phase electrical power and energy budget

- Description: Level and climb electrical power and total phase battery energy including auxiliary electronics power
- Formula (TeX): `\begin{aligned} P_{\text{level}} &= \frac{\tfrac{1}{2}\,\rho\,V^3\,S\left(C_{D,0} + K\,C_L^2\right)}{\eta_p\,\eta_{\text{motor}}\,\eta_{\text{esc}}}, \qquad P_{\text{climb}} = P_{\text{level}} + \frac{m\,g\,V_v}{\eta_p\,\eta_{\text{motor}}\,\eta_{\text{esc}}} \\[6pt] E_{\text{phase}} &= \frac{P_{\text{climb}}\,t_{\text{climb}} + P_{\text{level}}\,t_{\text{level}} + P_{\text{aux}}\,(t_{\text{climb}} + t_{\text{level}})}{\eta_{\text{batt}}} \end{aligned}`

When evaluating a drawn drone airframe, Ostrich computes zero-lift drag from skin friction and wetted area (C_D,0 = C_fe S_wet / S, Raymer Eq. 12.23), accounts for headwind by reducing ground speed to V - V_wind, adds climb energy and continuous avionics/payload power draw, and checks both remaining energy reserve and continuous pack power limit (W/kg). For VTOL studies with hover time set, hover shaft power is added using actuator-disc momentum theory and hover figure of merit (Gundlach Eq. 8.10).

| Symbol (TeX) | Meaning | Units |
| --- | --- | --- |
| `P_{\text{level}},\; P_{\text{climb}}` | Propulsion electrical power in level flight and climb | W |
| `P_{\text{aux}}` | Continuous autopilot, radio, and payload electrical draw | W |
| `V_v` | Vertical climb rate | m / s |
| `t_{\text{climb}},\; t_{\text{level}}` | Duration of climb and level flight in the phase | h |
| `E_{\text{phase}}` | Battery energy drawn during the phase | Wh |

### Typical design trade-offs

- **Batteries stay heavy all the way to landing:** Unlike liquid fuel, a depleted battery weighs the same as a full one. As range increases, battery mass fraction climbs linearly and drives the weight escalation factor rapidly upward once total scaling fractions pass roughly 0.7 to 0.8.
- **Headwinds and electronics draw penalise slow cruise:** Flying near best L/D minimises aerodynamic drag, but strong headwinds cut ground speed and raise Wh/km. High continuous payload and avionics power also shifts the best-range airspeed faster than the minimum-drag speed.
- **Specific energy versus continuous discharge power:** High-energy lithium-ion packs give more Wh/kg for long fixed-wing cruise, while lithium-polymer packs deliver higher continuous W/kg for steep climbs or VTOL hover. Checking both energy reserve and peak pack power prevents choosing cells that sag or overheat in climb.

### References

- Jay Gundlach, Designing Unmanned Aircraft Systems: A Comprehensive Approach (AIAA, 2012), Chapter 3, Eqs. 3.6, 3.7, 3.9, 3.18, 3.19, 3.43, 3.52, and 3.54, Figs. 3.2 and 3.6; Chapter 8, Eq. 8.10.
- Daniel P. Raymer, Aircraft Design: A Conceptual Approach (6th ed.), Table 3.1 and Eqs. 12.23 and 12.47.

### Run in Ostrich

- [Size a drone battery in Ostrich](https://ostrich.geoffreynyaga.com/drones/create)
- [Browse design gallery](https://ostrich.geoffreynyaga.com/gallery)
- [Start an aircraft project](https://ostrich.geoffreynyaga.com/projects/create)

## How to generate and analyse NACA airfoils

- URL: https://ostrich.geoffreynyaga.com/guides/naca-airfoil-analysis
- Category: Aerodynamics
- Summary: Generate 4-digit and 5-digit NACA coordinates analytically, compute thin-airfoil properties, and inspect viscous 2D polars.

### What this calculation answers

Choosing a wing section sets the airfoil's zero-lift angle, pitching moment, drag bucket, and stall behaviour. For NACA 4-digit and 5-digit families, the surface coordinates are defined by closed-form equations rather than lookup tables, so any valid designation can be generated on demand.

This guide explains how Ostrich builds NACA section coordinates, what thin-airfoil theory derives from the camber line alone, and how Ostrich evaluates viscous lift, profile drag, pitching moment, and boundary-layer transition locally with NeuralFoil.

### Governing equations

#### NACA 4-digit and 5-digit thickness distribution

- Description: Half-thickness distribution for NACA 4-digit and 5-digit airfoils with a closed trailing edge
- Formula (TeX): `y_t(x) = 5\,t\left(0.2969\sqrt{x} - 0.1260\,x - 0.3516\,x^2 + 0.2843\,x^3 - 0.1036\,x^4\right)`

Both the 4-digit and 5-digit families share this thickness envelope, where t is the maximum thickness-to-chord ratio from the last two digits (for example, t = 0.12 for NACA 2412 or NACA 23012). Using -0.1036 for the x⁴ coefficient closes the trailing edge cleanly at x = 1. Ostrich samples 120 cosine-spaced stations per surface so the leading edge is densely resolved.

| Symbol (TeX) | Meaning | Units |
| --- | --- | --- |
| `x` | Chordwise coordinate from leading edge (0) to trailing edge (1) | chord fraction |
| `y_t(x)` | Half-thickness measured normal to the camber line | chord fraction |
| `t` | Maximum thickness-to-chord ratio | dimensionless |

#### NACA 4-digit camber line and surface offsets

- Description: Piecewise parabolic camber line for NACA 4-digit airfoils
- Formula (TeX): `y_c(x) = \begin{cases} \dfrac{m}{p^2}\left(2px - x^2\right), & 0 \le x < p \\[8pt] \dfrac{m}{(1-p)^2}\left(1 - 2p + 2px - x^2\right), & p \le x \le 1 \end{cases}`

In a 4-digit designation such as 2412, the first digit gives maximum camber m = 0.02 and the second digit gives its chordwise position p = 0.4. Surface points are offset perpendicular to the camber line at angle theta = arctan(dy_c/dx): upper (x - y_t sin theta, y_c + y_t cos theta) and lower (x + y_t sin theta, y_c - y_t cos theta). Symmetric sections (00xx) have m = 0.

| Symbol (TeX) | Meaning | Units |
| --- | --- | --- |
| `m` | Maximum camber as a fraction of chord | chord fraction |
| `p` | Chordwise position of maximum camber | chord fraction |
| `y_c(x)` | Mean camber line height | chord fraction |

#### NACA 5-digit mean line (standard and reflexed)

- Description: NACA 5-digit design lift coefficient and standard cubic-linear mean camber line
- Formula (TeX): `c_{l,i} = \frac{3}{20}\,L, \qquad y_c(x) = \frac{c_{l,i}}{0.3}\,\frac{k_1}{6}\begin{cases} x^3 - 3mx^2 + m^2(3 - m)x, & x < m \\[4pt] m^3(1 - x), & x \ge m \end{cases}`

In a 5-digit designation such as 23012, the first digit L sets the design lift coefficient (0.3 for L = 2), the second digit selects published table constants (m, k_1) for the camber position, and the third digit is 0 for a standard mean line or 1 for a reflexed mean line (which adds a second constant k_2/k_1 to reduce pitching moment). NACA 6-series sections are defined by a target pressure distribution rather than a shape equation, so they require tabulated coordinates.

| Symbol (TeX) | Meaning | Units |
| --- | --- | --- |
| `L` | First digit of the 5-digit designation | integer |
| `c_{l,i}` | Design lift coefficient | dimensionless |
| `m,\; k_1` | Published 5-digit mean-line constants | dimensionless |

#### Thin-airfoil theory integrals

- Description: Thin-airfoil theory expressions for zero-lift angle of attack, quarter-chord pitching moment coefficient, and lift-curve slope
- Formula (TeX): `\alpha_{L=0} = -\frac{1}{\pi}\int_0^\pi \frac{dy_c}{dx}(\cos\theta - 1)\,d\theta, \qquad c_{m,c/4} = \frac{\pi}{4}(A_2 - A_1), \qquad c_{l,\alpha} = 2\pi`

Changing variables to x = (1 - cos theta)/2 removes the leading-edge singularity and lets Ostrich integrate zero-lift angle and quarter-chord pitching moment directly from the analytic camber slope using Simpson's rule, where A_n = (2/pi) integral of (dy_c/dx) cos(n theta) d theta.

| Symbol (TeX) | Meaning | Units |
| --- | --- | --- |
| `\alpha_{L=0}` | Zero-lift angle of attack | rad (reported in deg) |
| `c_{m,c/4}` | Quarter-chord pitching moment coefficient | dimensionless |
| `c_{l,\alpha}` | Inviscid 2D lift-curve slope | 1 / rad |

#### Viscous 2D polar prediction with NeuralFoil

- Description: NeuralFoil maps 18 Kulfan shape parameters and flow conditions to lift, drag, moment, transition locations, and confidence
- Formula (TeX): `(c_l,\; c_d,\; c_{m,c/4},\; x_{\text{tr,u}},\; x_{\text{tr,l}},\; \text{conf}) = f_{\text{NF}}(\text{Kulfan}_{18},\; \alpha,\; Re,\; M,\; N_{\text{crit}})`

Thin-airfoil theory cannot predict profile drag, boundary-layer transition, or stall. Ostrich bundles a local TypeScript port of the NeuralFoil 0.4.3 small scalar model, which fits 18 Kulfan parameters to the section coordinates and predicts viscous section polars across angle of attack, Reynolds number, Mach number, and amplification factor N_crit with natural transition.

| Symbol (TeX) | Meaning | Units |
| --- | --- | --- |
| `c_l,\; c_d` | 2D section lift and profile drag coefficients | dimensionless |
| `x_{\text{tr,u}},\; x_{\text{tr,l}}` | Upper and lower surface transition locations | chord fraction |
| `Re,\; M,\; N_{\text{crit}}` | Reynolds number, Mach number, and e^N transition factor | dimensionless |

### Typical design trade-offs

- **Camber increases lift at the cost of nose-down pitching moment:** Adding camber raises maximum lift coefficient and shifts zero-lift angle negative, allowing lower cruise angle of attack. It also produces a larger nose-down pitching moment that the tail must trim out; reflexed 5-digit sections trade some maximum lift to keep pitching moment near zero for flying wings.
- **Thickness helps structure and stall, but raises drag:** Thicker sections (12% to 18%) provide deeper spars, more internal fuel or battery room, and gentler leading-edge stall characteristics, while thinner sections reduce profile drag at higher speeds.
- **Check Reynolds number and model confidence near stall:** Small UAV wings fly at much lower Reynolds numbers than crewed aircraft, where laminar separation raises drag and lowers maximum lift. NeuralFoil 0.4.3 training covers roughly ±40°, Mach up to 0.7, and Reynolds numbers from 1,000 to 100 million; always check the confidence score near stall and do not treat 2D section c_l,max alone as the 3D wing stall limit.

### References

- Ira H. Abbott and Albert E. von Doenhoff, Theory of Wing Sections, Appendices I–II.
- Eastman N. Jacobs, Kenneth E. Ward, and Robert M. Pinkerton, The Characteristics of 78 Related Airfoil Sections from Tests in the Variable-Density Wind Tunnel, NACA Report 460 (4-digit family).
- Eastman N. Jacobs, Robert M. Pinkerton, and Harry Greenberg, Tests of Related Forward-Camber Airfoils in the Variable-Density Wind Tunnel, NACA Report 610 (5-digit family).
- Peter Sharpe, NeuralFoil 0.4.3 small scalar model (ported locally in neuralfoil-ts).

### Run in Ostrich

- [Analyse an airfoil in Ostrich](https://ostrich.geoffreynyaga.com/projects/create)
- [Start a drone study](https://ostrich.geoffreynyaga.com/drones/create)
- [Browse design gallery](https://ostrich.geoffreynyaga.com/gallery)

## Aircraft and UAV V-n diagram: manoeuvre and gust flight envelope

- URL: https://ostrich.geoffreynyaga.com/guides/aircraft-vn-diagram
- Category: Structures
- Summary: Plot the positive and negative manoeuvre boundaries alongside FAR 23 Pratt vertical gust lines to find the governing limit and ultimate structural load factors.

### What this calculation answers

Every wing spar, carry-through structure, and tail attachment must be sized for the highest aerodynamic load the airframe will see in flight. A V-n diagram maps equivalent airspeed on the horizontal axis against normal load factor n (lift divided by weight) on the vertical axis, showing both aerodynamic stall limits and structural strength limits on one chart.

This calculation answers the stall speed VS, corner (manoeuvring) speed VA, design dive speed VD, Pratt gust alleviation factor Kg, gust load factors at cruise and dive, and whether pilot/autopilot manoeuvres or atmospheric turbulence set the governing structural limit load factor and 1.5x ultimate load factor.

### Governing equations

#### Aerodynamic stall boundary parabola

- Description: Maximum aerodynamic load factor equals half sea-level air density times airspeed squared times wing area times maximum lift coefficient divided by weight
- Formula (TeX): `n_{\text{stall}}(V) = \frac{\frac{1}{2}\,\rho_0\,V^2\,S\,C_{L,\max}}{W} = \frac{\rho_0\,C_{L,\max}}{2\,(W/S)}\,V^2`

Below the manoeuvring speed VA, the wing stalls before reaching the structural limit load factor. The same parabolic form applies in inverted flight using the negative maximum lift coefficient CL,max,neg (typically around -0.75 times positive CL,max for cambered sections).

| Symbol (TeX) | Meaning | Units |
| --- | --- | --- |
| `n_{\text{stall}}` | Maximum load factor before aerodynamic stall | g (dimensionless) |
| `\rho_0` | Sea-level standard air density (1.225 kg/m³) | kg / m³ |
| `V` | Equivalent airspeed | m / s |
| `W / S` | Wing loading (weight per unit reference wing area) | N / m² |
| `C_{L,\max}` | Clean positive (or negative) maximum lift coefficient | dimensionless |

#### Stall speed, corner speed, and FAR 23 normal-category floor

- Description: Stall speed, corner manoeuvring speed, and FAR 23.337 minimum positive limit load factor
- Formula (TeX): `V_S = \sqrt{\frac{2\,(W/S)}{\rho_0\,C_{L,\max}}}, \qquad V_A = V_S\sqrt{n_{\text{lim},+}}, \qquad n_{\min} = \min\!\left(3.8,\; 2.1 + \frac{24000}{W_{\text{lb}} + 10000}\right)`

Corner speed VA is where the positive stall parabola meets the horizontal positive limit load factor n_lim,+. Below VA, full pitch deflection stalls the wing before overstressing the structure. Under 14 CFR §23.337, normal-category aeroplanes require at least n_min positive limit load (capped at 3.8 g for light aircraft) and at least -0.4 times the positive limit in negative g.

| Symbol (TeX) | Meaning | Units |
| --- | --- | --- |
| `V_S` | 1 g clean stall speed at sea level | m / s |
| `V_A` | Design manoeuvring (corner) speed | m / s |
| `n_{\text{lim},+}` | Design positive manoeuvre limit load factor | g |
| `W_{\text{lb}}` | Maximum takeoff weight in pounds-force | lbf |

#### Pratt gust alleviation factor and gust load increment

- Description: Aeroplane mass ratio, Pratt gust alleviation factor Kg, and vertical gust load factor increment
- Formula (TeX): `\mu_g = \frac{2\,(W/S)_{\text{mass}}}{\rho_0\,\bar{c}\,C_{L_\alpha}}, \qquad K_g = \frac{0.88\,\mu_g}{5.3 + \mu_g}, \qquad n_{\text{gust}} = 1 \pm \frac{K_g\,U_{de}\,V\,C_{L_\alpha}\,\rho_0}{2\,(W/S)_{\text{force}}}`

A vertical gust changes angle of attack by approximately Ude/V. Because the aircraft begins accelerating vertically as it enters the gust, the Pratt alleviation factor Kg reduces the peak load increment below the rigid sharp-edged value. Standard 14 CFR §23.333 derived gust velocities at sea level are Ude = 15.24 m/s (50 ft/s) at cruise speed VC and 7.62 m/s (25 ft/s) at dive speed VD. The 3D wing lift-curve slope CL_alpha is estimated from aspect ratio via the Helmbold/Polhamus relation or Ostrich's browser Vortex Lattice solver.

| Symbol (TeX) | Meaning | Units |
| --- | --- | --- |
| `\mu_g` | Aeroplane mass ratio | dimensionless |
| `\bar{c}` | Wing mean aerodynamic chord | m |
| `C_{L_\alpha}` | 3D wing lift-curve slope | 1 / rad |
| `K_g` | Pratt gust alleviation factor | dimensionless |
| `U_{de}` | Derived equivalent vertical gust velocity | m / s |

#### Governing limit and ultimate structural load factor

- Description: Governing positive limit load factor and 1.5 times ultimate structural load factor
- Formula (TeX): `n_{\text{gov}} = \max\!\left(n_{\text{lim},+},\; n_{\text{gust},V_C,+},\; n_{\text{gust},V_D,+}\right), \qquad n_{\text{ult}} = 1.5\,n_{\text{gov}}`

The structure must carry the governing limit load factor without permanent yielding and the 1.5x ultimate load factor without failure. Low-wing-loading UAVs frequently experience higher positive and negative gust load factors than their nominal 3.8 g manoeuvre limit.

| Symbol (TeX) | Meaning | Units |
| --- | --- | --- |
| `n_{\text{gov}}` | Governing positive limit load factor | g |
| `n_{\text{ult}}` | Ultimate structural design load factor (1.5 safety factor) | g |

### Typical design trade-offs

- **Low wing loading makes gusts govern over manoeuvres:** Because gust load increment scales inversely with wing loading, lightly loaded mapping UAVs and sailplanes often see gust loads above 4.5 g to 6 g in a 15.24 m/s gust even when manoeuvres are limited to 3.8 g. Raising wing loading or lowering aspect ratio reduces gust sensitivity at the cost of higher stall speed or induced drag.
- **Higher dive speed expands the structural box:** FAR 23 typically sets dive speed VD at 1.40 times cruise speed VC (while small UAVs often use 1.25 to 1.40). A larger VD/VC margin protects against inadvertent overspeed in a descent, but increases dynamic pressure at dive and raises dive gust loads and aeroelastic flutter requirements.
- **Corner speed VA must stay below dive speed VD:** If a very high limit load factor or very low CL,max pushes corner speed VA past dive speed VD, the wing cannot aerodynamically pull the structural limit before exceeding redline airspeed.

### References

- 14 CFR §23.333 (Flight envelope), §23.335 (Design airspeeds), §23.337 (Limit maneuvering load factors), and §23.341 (Gust load factors).
- Daniel P. Raymer, Aircraft Design: A Conceptual Approach (6th ed.), Section 14.3 (Flight Loads and V-n Diagram).
- Andy J. Keane, Andras Sobester, and James P. Scanlan, Small Unmanned Fixed-wing Aircraft Design: A Practical Approach (2017), Section 11.3.

### Run in Ostrich

- [Run V-n diagram in an aircraft project](https://ostrich.geoffreynyaga.com/projects/create)
- [Verify a drone flight envelope](https://ostrich.geoffreynyaga.com/drones/create)
- [Open stall speed calculator](https://ostrich.geoffreynyaga.com/calculators/stall-speed)
- [Browse 3D design gallery](https://ostrich.geoffreynyaga.com/gallery)

## Aircraft and UAV component drag build-up (CD,0)

- URL: https://ostrich.geoffreynyaga.com/guides/component-drag-buildup
- Category: Aerodynamics
- Summary: Build zero-lift parasite drag (CD,0) from component wetted areas, Reynolds-dependent skin friction, thickness and fineness form factors, interference factors, and miscellaneous drag.

### What this calculation answers

Zero-lift parasite drag coefficient (CD,0) sets cruise power, maximum airspeed, climb margin, and battery or fuel endurance. Relying on a single guessed equivalent skin-friction number hides which part of the airframe actually drives drag.

This method sums skin friction, pressure form drag, and interference drag across the wing, fuselage, empennage, landing gear, and UAV-specific components such as external camera gimbals and stopped VTOL lift propellers, then applies a leakage and protuberance allowance to obtain total CD,0 and equivalent skin-friction coefficient Cfe.

### Governing equations

#### Component drag build-up summation

- Description: Total zero-lift drag coefficient equals one plus leakage fraction times the sum of component friction-form-interference drag and miscellaneous frontal drag over reference wing area
- Formula (TeX): `C_{D,0} = (1 + f_{\text{misc}})\left[\frac{1}{S_{\text{ref}}}\sum_c C_{f,c}\,FF_c\,Q_c\,S_{\text{wet},c} + \sum_m C_{D\pi,m}\,Q_m\,\frac{A_{\text{front},m}}{S_{\text{ref}}}\right]`

Each streamlined component contributes proportionally to its wetted area ratio Swet/Sref, flat-plate skin-friction coefficient Cf evaluated at its own characteristic Reynolds number, form factor FF for pressure drag due to thickness or fineness, and interference factor Q for junction flow.

| Symbol (TeX) | Meaning | Units |
| --- | --- | --- |
| `C_{D,0}` | Total zero-lift parasite drag coefficient | dimensionless |
| `C_{f,c}` | Mixed laminar-turbulent flat-plate skin friction coefficient | dimensionless |
| `FF_c` | Component pressure-drag form factor | dimensionless |
| `Q_c` | Component interference factor | dimensionless |
| `S_{\text{wet},c} / S_{\text{ref}}` | Component wetted area divided by wing reference area | dimensionless |
| `f_{\text{misc}}` | Leakage, control gaps, and protuberance allowance | fraction |

#### Mixed laminar (Blasius) and turbulent (Prandtl-Schlichting) skin friction

- Description: Blasius laminar skin friction, Prandtl-Schlichting turbulent skin friction with compressibility correction, and laminar-fraction weighted blend
- Formula (TeX): `C_{f,\text{lam}} = \frac{1.328}{\sqrt{Re}}, \qquad C_{f,\text{turb}} = \frac{0.455}{(\log_{10} Re)^{2.58}\,(1 + 0.144\,M^2)^{0.65}}, \qquad C_f = x_{\text{lam}}\,C_{f,\text{lam}} + (1 - x_{\text{lam}})\,C_{f,\text{turb}}`

Reynolds number Re = rho * V * L / mu is evaluated from ISA density and Sutherland dynamic viscosity using mean chord for wings/tails and total length for fuselages. Small composite UAV wings flying at Re = 150,000 to 400,000 typically sustain 15% to 40% laminar run, whereas riveted metal light-aircraft wings often transition near 10%.

| Symbol (TeX) | Meaning | Units |
| --- | --- | --- |
| `Re` | Component Reynolds number at cruise airspeed and altitude | dimensionless |
| `M` | Cruise Mach number | dimensionless |
| `x_{\text{lam}}` | Laminar boundary-layer fraction of chord or length | fraction (0 to 1) |

#### Lifting-surface and fuselage form factors (Raymer Eqs. 12.30–12.31)

- Description: Raymer lifting-surface form factor from thickness ratio and sweep, and fuselage form factor from fineness ratio
- Formula (TeX): `FF_{\text{surface}} = \left[1 + \frac{0.6}{(x/c)_m}\left(\frac{t}{c}\right) + 100\left(\frac{t}{c}\right)^4\right]\max\!\left(1,\; 1.34\,M^{0.18}(\cos\Lambda_m)^{0.28}\right), \qquad FF_{\text{body}} = 1 + \frac{60}{f^3} + \frac{f}{400}`

Thicker airfoils and stubby fuselages with low fineness ratio f = L / D experience stronger adverse pressure gradients and higher pressure drag. Conventional empennages use interference Q = 1.04, V-tails use Q = 1.03, and twin-boom H-tails use Q = 1.08 (Raymer p. 425).

| Symbol (TeX) | Meaning | Units |
| --- | --- | --- |
| `t / c` | Airfoil maximum thickness-to-chord ratio | dimensionless |
| `(x/c)_m` | Chordwise location of maximum thickness (typically 0.30) | chord fraction |
| `\Lambda_m` | Sweep angle of maximum-thickness line | deg |
| `f = L / D_{\text{eq}}` | Fuselage fineness ratio | dimensionless |

#### Protuberances, fixed landing gear, and stopped VTOL lift rotors

- Description: Incremental zero-lift drag contributions from fixed landing gear, semi-faired external camera gimbals, and stopped VTOL lift propellers
- Formula (TeX): `\Delta C_{D,0,\text{gear}} = \frac{1.2\times 1.4\,A_{\text{gear}}}{S_{\text{ref}}}, \qquad \Delta C_{D,0,\text{gimbal}} = \frac{0.5\,A_{\text{gimbal}}}{S_{\text{ref}}}, \qquad \Delta C_{D,0,\text{rotors}} = \frac{1.1\,N_r\,(0.035\,A_{\text{disc}})}{S_{\text{ref}}}`

Non-streamlined items are evaluated on their frontal area rather than wetted area. On quadplane VTOL UAVs, four stopped lift propellers and their booms routinely add 20% to 35% of total cruise parasite drag unless blades fold or align cleanly with the freestream.

| Symbol (TeX) | Meaning | Units |
| --- | --- | --- |
| `A_{\text{gear}},\; A_{\text{gimbal}}` | Frontal projected area of fixed gear or external payload | m² |
| `N_r,\; A_{\text{disc}}` | Number of stopped lift rotors and single rotor disc area | count, m² |

### Typical design trade-offs

- **Wetted area ratio drives baseline drag more than small airfoil changes:** For a clean aircraft, total wetted area divided by wing reference area (Swet/Sref) is typically 4 to 6. Shaving fuselage cross-section or tail boom diameter often saves more cruise drag than switching between two similar 12% airfoils.
- **Fixed gear, gimbals, and stopped VTOL rotors dominate drag budgets:** A single unfaired camera turret or four stopped VTOL lift propellers can contribute as much drag as the entire fuselage. Check component shares before optimizing wing laminar flow.
- **Low Reynolds numbers raise UAV skin friction sharply:** Because Cf rises as Reynolds number drops, a 2 m fixed-wing drone cruising at 22 m/s has roughly double the skin-friction coefficient of a general aviation aircraft, making surface smoothness and laminar preservation especially valuable.

### References

- Daniel P. Raymer, Aircraft Design: A Conceptual Approach (6th ed.), Chapter 12 (Eqs. 12.16, 12.30, 12.31, Sections 12.5.3 and 12.5.9, Table 12.6, pp. 425–430).
- Snorri Gudmundsson, General Aviation Aircraft Design: Applied Methods and Procedures (2013), Chapter 15 (Drag Analysis, pp. 681–685).
- Jay Gundlach, Designing Unmanned Aircraft Systems: A Comprehensive Approach (AIAA, 2012), Chapter 5 (Section 5.4 and VTOL rotor drag).

### Run in Ostrich

- [Run full drag build-up in an aircraft project](https://ostrich.geoffreynyaga.com/projects/create)
- [Check drone drag build-up](https://ostrich.geoffreynyaga.com/drones/create)
- [Read constraint diagram guide](https://ostrich.geoffreynyaga.com/guides/read-constraint-diagram)
- [Browse 3D design gallery](https://ostrich.geoffreynyaga.com/gallery)
