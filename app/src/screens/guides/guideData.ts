export interface GuideVariable {
  symbolTex: string;
  meaning: string;
  units: string;
}

export interface GuideEquation {
  title: string;
  tex: string;
  texLabel: string;
  explanation: string;
  variables: GuideVariable[];
}

export interface GuideTradeoff {
  heading: string;
  body: string;
}

export interface GuideAction {
  label: string;
  to: string;
}

export type GuideCategory =
  | "Aircraft"
  | "Drones"
  | "Aerodynamics"
  | "Structures"
  | "Stability";

export interface Guide {
  slug: string;
  category: GuideCategory;
  title: string;
  seoTitle: string;
  seoDescription: string;
  summary: string;
  whatItAnswers: string[];
  equations: GuideEquation[];
  tradeoffs: GuideTradeoff[];
  references: string[];
  primaryAction: GuideAction;
  secondaryActions: GuideAction[];
  relatedSlugs: string[];
}

export const GUIDES_INDEX_METADATA = {
  title: "Aircraft and Drone Design Guides — Ostrich",
  description:
    "Engineering guides and interactive calculators for conceptual aircraft and fixed-wing drone design: MTOW estimation, wing sizing, constraint diagrams, V-n flight envelopes, component drag build-up, UAV battery sizing, and NACA airfoil analysis.",
};

export const GUIDES: readonly Guide[] = [
  {
    slug: "estimate-aircraft-mtow",
    category: "Aircraft",
    title: "How to estimate aircraft maximum takeoff weight",
    seoTitle:
      "How to Estimate Aircraft Maximum Takeoff Weight (MTOW) — Ostrich",
    seoDescription:
      "Learn how iterative takeoff weight sizing combines payload, crew, Breguet cruise fuel fraction, and Raymer empty-weight regressions across four textbook methods.",
    summary:
      "Estimate maximum takeoff weight from payload, crew, range, and propulsion type before drawing the airframe.",
    whatItAnswers: [
      "Maximum takeoff weight (MTOW) is the first number you need in conceptual aircraft design. Before you size a wing, select an engine, or lay out a fuselage, you need a working estimate of how heavy the loaded aircraft will be.",
      "This calculation answers how much total weight is required to carry a given crew, passenger, baggage, and payload load over a design range, accounting for both the fuel burned in flight and the empty airframe weight needed to carry it. Ostrich solves the balance iteratively across four textbook mission-fraction methods (Raymer, Gudmundsson, Roskam, and Sadraey) and reports each result alongside their mean.",
    ],
    equations: [
      {
        title: "Iterative takeoff weight balance",
        tex: "W_0 = \\frac{W_{\\text{crew}} + W_{\\text{payload}}}{1 - \\dfrac{W_f}{W_0} - \\dfrac{W_e}{W_0}}",
        texLabel:
          "Takeoff weight equals crew weight plus payload weight divided by one minus the fuel fraction minus the empty-weight fraction",
        explanation:
          "The numerator is the fixed useful load. In Ostrich, crew weight uses 200 lb per crew member, passenger weight uses 180 lb per passenger plus 50 lb of baggage per passenger, and any additional payload is added directly. Because the empty-weight fraction depends on takeoff weight, the equation is solved iteratively by bisection until both sides converge.",
        variables: [
          {
            symbolTex: "W_0",
            meaning: "Maximum takeoff weight (MTOW)",
            units: "lbf",
          },
          {
            symbolTex: "W_{\\text{crew}}",
            meaning: "Total flight crew weight",
            units: "lbf",
          },
          {
            symbolTex: "W_{\\text{payload}}",
            meaning: "Passengers, baggage, and mission payload weight",
            units: "lbf",
          },
          {
            symbolTex: "W_f / W_0",
            meaning: "Total mission fuel-weight fraction, including reserve",
            units: "dimensionless",
          },
          {
            symbolTex: "W_e / W_0",
            meaning: "Empty-weight fraction",
            units: "dimensionless",
          },
        ],
      },
      {
        title: "Statistical empty-weight fraction",
        tex: "\\frac{W_e}{W_0} = A\\,W_0^{C}",
        texLabel:
          "Empty-weight fraction equals A times takeoff weight to the power C",
        explanation:
          "Historical regressions from Raymer Table 3.1 relate empty-weight fraction to takeoff weight for each aircraft category. Larger aircraft generally have slightly lower empty-weight fractions because the exponent C is negative. For example, Ostrich uses A = 2.36, C = -0.18 for single-engine general aviation, A = 1.51, C = -0.10 for twin-engine general aviation, A = 1.02, C = -0.06 for jet transports, and A = 0.86, C = -0.05 for unpowered sailplanes.",
        variables: [
          {
            symbolTex: "A",
            meaning: "Category regression coefficient (imperial units)",
            units: "lbf^(-C)",
          },
          {
            symbolTex: "C",
            meaning: "Category regression exponent",
            units: "dimensionless",
          },
        ],
      },
      {
        title: "Cruise weight fraction (Breguet range equation)",
        tex: "\\frac{W_4}{W_3} = \\exp\\!\\left(-\\frac{R\\,c_{\\text{bhp}}}{550\\,\\eta_p\\,(L/D)}\\right) \\quad \\text{(propeller)}, \\qquad \\frac{W_4}{W_3} = \\exp\\!\\left(-\\frac{R\\,c_t}{V\\,0.866\\,(L/D)_{\\max}}\\right) \\quad \\text{(jet)}",
        texLabel:
          "Cruise weight fraction from the Breguet range equation for propeller and jet aircraft",
        explanation:
          "The cruise segment usually accounts for most of the fuel burned. For propeller aircraft, cruise is evaluated at maximum lift-to-drag ratio using brake specific fuel consumption and propeller efficiency. For jet aircraft, cruise lift-to-drag ratio is taken as 0.866 of maximum lift-to-drag ratio and evaluated with thrust specific fuel consumption and cruise true airspeed. Unpowered sailplanes carry no fuel, so their fuel fraction is zero.",
        variables: [
          {
            symbolTex: "W_4 / W_3",
            meaning: "End-of-cruise weight over start-of-cruise weight",
            units: "dimensionless",
          },
          {
            symbolTex: "R",
            meaning: "Design range",
            units: "ft (propeller) or nm (jet)",
          },
          {
            symbolTex: "c_{\\text{bhp}}",
            meaning:
              "Brake specific fuel consumption (lb/hp/hr divided by 3,600)",
            units: "lb / (hp·s)",
          },
          {
            symbolTex: "\\eta_p",
            meaning: "Cruise propeller efficiency",
            units: "dimensionless",
          },
          {
            symbolTex: "c_t",
            meaning: "Jet thrust specific fuel consumption",
            units: "1 / hr",
          },
          {
            symbolTex: "V",
            meaning: "Jet cruise true airspeed",
            units: "kt",
          },
          {
            symbolTex: "L/D",
            meaning: "Aerodynamic lift-to-drag ratio",
            units: "dimensionless",
          },
        ],
      },
      {
        title: "Mission fuel fraction with reserve allowance",
        tex: "\\frac{W_f}{W_0} = (1 + f_{\\text{res}})\\left(1 - \\prod_i \\frac{W_i}{W_{i-1}}\\right)",
        texLabel:
          "Total fuel fraction equals one plus the reserve allowance times one minus the product of mission segment weight fractions",
        explanation:
          "Non-cruise segments such as engine start, taxi, takeoff, climb, descent, and landing are represented by historical segment weight fractions. Ostrich applies a 5% reserve and trapped-fuel allowance across methods (and 6% for Raymer jet sizing per Raymer Eq. 3.13) so the fuel fraction reflects usable and trapped fuel.",
        variables: [
          {
            symbolTex: "f_{\\text{res}}",
            meaning: "Reserve and trapped-fuel allowance fraction",
            units: "dimensionless",
          },
          {
            symbolTex: "W_i / W_{i-1}",
            meaning: "Individual mission-segment weight fraction",
            units: "dimensionless",
          },
        ],
      },
    ],
    tradeoffs: [
      {
        heading: "Weight growth accelerates near the denominator limit",
        body: "When the sum of empty-weight fraction and fuel fraction approaches 1, small additions to payload or range cause large increases in takeoff weight. If no physical solution converges, the mission range is too long for the assumed lift-to-drag ratio, fuel consumption, or propulsion efficiency.",
      },
      {
        heading: "Lift-to-drag ratio and propeller efficiency compound over long range",
        body: "Because aerodynamic efficiency and propeller efficiency sit inside the exponential of the Breguet equation, improving either one lowers fuel fraction and shrinks the entire airframe. Early estimates assume a baseline L/D until drag buildup and wing geometry refine it.",
      },
      {
        heading: "Comparing four textbook methods reveals mission sensitivity",
        body: "Raymer, Gudmundsson, Roskam, and Sadraey use slightly different non-cruise segment fractions. Seeing all four intersections on one chart shows how sensitive the takeoff weight is to climb and taxi assumptions before detailed component weights are calculated.",
      },
    ],
    references: [
      "Daniel P. Raymer, Aircraft Design: A Conceptual Approach (6th ed.), Chapter 3, Tables 3.1–3.4 and Eqs. 3.6, 3.10, and 3.13.",
      "Snorri Gudmundsson, General Aviation Aircraft Design: Applied Methods and Procedures (2013), Chapter 6.",
      "Jan Roskam, Airplane Design, Part I (mission segment weight fractions).",
      "Mohammad H. Sadraey, Aircraft Design: A Systems Engineering Approach, Chapter 4, Eqs. 4.14, 4.16, and 4.18.",
    ],
    primaryAction: {
      label: "Start an aircraft project",
      to: "/projects/create",
    },
    secondaryActions: [
      { label: "Open MTOW calculator", to: "/calculators/mtow" },
      { label: "Browse design gallery", to: "/gallery" },
      { label: "Start a drone study", to: "/drones/create" },
    ],
    relatedSlugs: [
      "size-aircraft-wing",
      "read-constraint-diagram",
      "size-fixed-wing-uav-battery",
    ],
  },
  {
    slug: "size-aircraft-wing",
    category: "Aircraft",
    title: "How to size an aircraft wing",
    seoTitle: "How to Size an Aircraft Wing — Wing Area, Loading & Planform — Ostrich",
    seoDescription:
      "Calculate aircraft wing area, stall wing loading, cruise lift coefficient, induced drag factor, Oswald span efficiency, and tapered wing chords.",
    summary:
      "Turn takeoff weight and stall speed into reference wing area, cruise lift coefficient, induced drag factor, and planform chords.",
    whatItAnswers: [
      "Once you have an estimated takeoff weight, wing sizing determines how large the wing must be and what shape it should take. The wing has to generate enough lift at low speed to satisfy stall and field-length limits while keeping drag low in cruise.",
      "This calculation answers the reference wing area, required engine power from the chosen design point, mid-cruise lift coefficient, induced drag factor, and basic tapered planform chords that feed directly into airfoil selection, drag buildup, and structural load analysis.",
    ],
    equations: [
      {
        title: "Stall-speed wing-loading limit",
        tex: "\\left(\\frac{W}{S}\\right)_{\\text{stall}} = \\frac{1}{2}\\,\\rho_0\\,C_{L,\\max}\\,V_s^2",
        texLabel:
          "Maximum wing loading for stall equals one half times sea-level air density times maximum lift coefficient times stall speed squared",
        explanation:
          "A maximum allowable stall speed sets an upper bound on wing loading at sea level. Higher maximum lift coefficient from flaps or a higher-lift section allows a smaller wing for the same stall speed.",
        variables: [
          {
            symbolTex: "W/S",
            meaning: "Wing loading",
            units: "lb / ft²",
          },
          {
            symbolTex: "\\rho_0",
            meaning: "ISA sea-level air density (0.002378)",
            units: "slug / ft³",
          },
          {
            symbolTex: "C_{L,\\max}",
            meaning: "Maximum wing lift coefficient in landing or clean configuration",
            units: "dimensionless",
          },
          {
            symbolTex: "V_s",
            meaning: "Target stall speed (1 kt = 1.688 ft/s)",
            units: "ft / s",
          },
        ],
      },
      {
        title: "Reference wing area and installed power",
        tex: "S = \\frac{W_0}{W/S}, \\qquad P = \\frac{W_0}{W/P}",
        texLabel:
          "Reference wing area equals takeoff weight divided by wing loading, and installed power equals takeoff weight divided by power loading",
        explanation:
          "Choosing a feasible design point (W/S, W/P) on the constraint diagram directly fixes both the reference wing area and total required brake horsepower from the design takeoff weight.",
        variables: [
          {
            symbolTex: "S",
            meaning: "Reference wing area",
            units: "ft²",
          },
          {
            symbolTex: "W_0",
            meaning: "Design takeoff weight",
            units: "lbf",
          },
          {
            symbolTex: "W/P",
            meaning: "Power loading at the selected design point",
            units: "lb / hp",
          },
          {
            symbolTex: "P",
            meaning: "Total installed shaft power",
            units: "hp",
          },
        ],
      },
      {
        title: "Mid-cruise lift coefficient",
        tex: "C_{L,\\text{cruise}} = \\frac{2\\,\\overline{W}_{\\text{cruise}}}{\\rho\\,S\\,V_{\\text{cruise}}^2}",
        texLabel:
          "Cruise lift coefficient equals two times average cruise weight divided by air density times wing area times cruise speed squared",
        explanation:
          "The mid-cruise lift coefficient tells you where the wing operates for most of the flight, guiding airfoil selection and root incidence angle. Ostrich computes average cruise weight as the midpoint between start-of-cruise and end-of-cruise weights using ISA air density at cruise altitude.",
        variables: [
          {
            symbolTex: "\\overline{W}_{\\text{cruise}}",
            meaning: "Average aircraft weight during cruise",
            units: "lbf",
          },
          {
            symbolTex: "\\rho",
            meaning: "Air density at cruise altitude",
            units: "slug / ft³",
          },
          {
            symbolTex: "V_{\\text{cruise}}",
            meaning: "Cruise true airspeed",
            units: "ft / s",
          },
        ],
      },
      {
        title: "Induced drag factor and Oswald span efficiency",
        tex: "K = \\frac{1}{\\pi\\,e\\,AR}, \\qquad e = 1.78\\left(1 - 0.045\\,AR^{0.68}\\right) - 0.64",
        texLabel:
          "Induced drag factor K equals one over pi times Oswald efficiency times aspect ratio, with Raymer straight-wing Oswald efficiency",
        explanation:
          "Induced drag depends on aspect ratio (AR = b²/S) and Oswald span efficiency. Before the full wing planform is drawn, Ostrich estimates straight-wing span efficiency from aspect ratio using Raymer Eq. 12.49.",
        variables: [
          {
            symbolTex: "K",
            meaning: "Induced drag factor",
            units: "dimensionless",
          },
          {
            symbolTex: "AR",
            meaning: "Wing aspect ratio, span squared divided by wing area",
            units: "dimensionless",
          },
          {
            symbolTex: "e",
            meaning: "Oswald span efficiency factor",
            units: "dimensionless",
          },
        ],
      },
      {
        title: "Straight-tapered planform chords",
        tex: "\\bar{c} = \\frac{S}{b}, \\qquad c_r = \\frac{2\\,\\bar{c}}{1 + \\lambda}, \\qquad c_t = \\lambda\\,c_r",
        texLabel:
          "Mean geometric chord equals wing area over span, root chord equals two times mean chord over one plus taper ratio, and tip chord equals taper ratio times root chord",
        explanation:
          "Given wing area, span, and taper ratio, these relations define the root and tip chords of a straight-tapered trapezoidal wing.",
        variables: [
          {
            symbolTex: "\\bar{c}",
            meaning: "Mean geometric chord",
            units: "ft or m",
          },
          {
            symbolTex: "b",
            meaning: "Wingspan",
            units: "ft or m",
          },
          {
            symbolTex: "\\lambda",
            meaning: "Taper ratio (tip chord divided by root chord)",
            units: "dimensionless",
          },
          {
            symbolTex: "c_r,\\; c_t",
            meaning: "Root chord and tip chord",
            units: "ft or m",
          },
        ],
      },
    ],
    tradeoffs: [
      {
        heading: "Wing loading balances stall speed against cruise efficiency",
        body: "A higher wing loading produces a smaller, lighter wing with lower wetted area and a smoother ride in gusts, but it raises stall speed and increases the runway length required for takeoff and landing.",
      },
      {
        heading: "Aspect ratio trades induced drag against structural weight",
        body: "Raising aspect ratio reduces induced drag in climb, loiter, and high-altitude cruise. At the same time, a longer, narrower wing carries higher root bending moments, requires a heavier spar, and offers less internal fuel volume.",
      },
      {
        heading: "Taper ratio affects stall progression and weight",
        body: "Moderate taper brings the spanwise lift distribution closer to elliptical and reduces outboard structural weight, while very small tip chords lower local Reynolds number and can cause the wingtips to stall before the root.",
      },
    ],
    references: [
      "Daniel P. Raymer, Aircraft Design: A Conceptual Approach (6th ed.), Table 5.5, Eqs. 12.47 and 12.49, and Appendix B Table B.1.",
      "Snorri Gudmundsson, General Aviation Aircraft Design: Applied Methods and Procedures (2013), Chapters 3 and 9, and Appendix A Eq. A-4.",
    ],
    primaryAction: {
      label: "Size a wing in Ostrich",
      to: "/projects/create",
    },
    secondaryActions: [
      { label: "Open wing loading calculator", to: "/calculators/wing-loading" },
      { label: "Open stall speed calculator", to: "/calculators/stall-speed" },
      { label: "Browse design gallery", to: "/gallery" },
      { label: "Start a drone study", to: "/drones/create" },
    ],
    relatedSlugs: [
      "read-constraint-diagram",
      "estimate-aircraft-mtow",
      "naca-airfoil-analysis",
    ],
  },
  {
    slug: "read-constraint-diagram",
    category: "Aircraft",
    title: "How to read an aircraft constraint diagram",
    seoTitle:
      "How to Read an Aircraft Constraint Diagram (W/S vs W/P & T/W) — Ostrich",
    seoDescription:
      "Understand how stall speed, takeoff run, climb rate, cruise speed, level turn, and service ceiling curves define the feasible design space on a constraint diagram.",
    summary:
      "Identify the feasible design space from stall, takeoff, climb, cruise, turn, and ceiling curves on a wing-loading chart.",
    whatItAnswers: [
      "An aircraft rarely fails because of one requirement in isolation; it fails because two requirements pull the wing and engine in opposite directions. A constraint diagram plots every performance requirement on the same axes so you can see which combinations of wing loading and power or thrust loading satisfy all of them at once.",
      "Reading the diagram tells you which requirement is setting the size of your wing, which requirement is setting the size of your engine, and where the lightest feasible design point sits.",
    ],
    equations: [
      {
        title: "Maximum-speed power loading",
        tex: "\\frac{W}{P} = \\frac{550\\,\\eta_{p,\\text{cruise}}}{\\dfrac{\\rho_0\\,V_{\\max}^3\\,C_{D,0}}{2\\,(W/S)} + \\dfrac{2\\,K\\,(W/S)}{\\rho\\,\\sigma\\,V_{\\max}}}",
        texLabel:
          "Power loading for maximum speed as a function of wing loading, zero-lift drag, induced drag factor, and altitude density ratio",
        explanation:
          "At low wing loading, parasite drag dominates and limits top speed; at high wing loading, induced drag rises. Each point on this curve gives the highest power loading (least power) that still reaches the target speed.",
        variables: [
          {
            symbolTex: "W/P",
            meaning: "Power loading",
            units: "lb / hp",
          },
          {
            symbolTex: "V_{\\max}",
            meaning: "Target maximum level speed",
            units: "ft / s",
          },
          {
            symbolTex: "C_{D,0}",
            meaning: "Zero-lift drag coefficient",
            units: "dimensionless",
          },
          {
            symbolTex: "\\sigma",
            meaning: "Density ratio at altitude (rho / rho_0)",
            units: "dimensionless",
          },
        ],
      },
      {
        title: "Rate-of-climb and service-ceiling power loading",
        tex: "\\frac{W}{P} = \\frac{\\sigma}{\\dfrac{ROC}{60\\,\\eta_{p,\\text{climb}}\\,550} + \\sqrt{\\dfrac{2\\,(W/S)}{\\rho\\,\\sqrt{3\\,C_{D,0}/K}}}\\,\\dfrac{1.155}{(L/D)_{\\max}\\,\\eta_{p,\\text{climb}}\\,550}}",
        texLabel:
          "Power loading for rate of climb and service ceiling as a function of wing loading",
        explanation:
          "For initial climb at sea level, sigma = 1 and rho = rho_0. For the service ceiling, the same expression is evaluated at the ceiling air density and density ratio with the ceiling climb rate (typically 100 ft/min).",
        variables: [
          {
            symbolTex: "ROC",
            meaning: "Required rate of climb",
            units: "ft / min",
          },
          {
            symbolTex: "\\eta_{p,\\text{climb}}",
            meaning: "Climb propeller efficiency",
            units: "dimensionless",
          },
          {
            symbolTex: "(L/D)_{\\max}",
            meaning: "Maximum lift-to-drag ratio",
            units: "dimensionless",
          },
        ],
      },
      {
        title: "Mission-phase thrust-to-weight constraints",
        tex: "\\begin{aligned} \\left(\\frac{T}{W}\\right)_{\\text{turn}} &= q\\left(\\frac{C_{D,0}}{W/S} + K\\left(\\frac{n}{q}\\right)^2\\frac{W}{S}\\right) + \\frac{P_S}{V} \\\\[6pt] \\left(\\frac{T}{W}\\right)_{\\text{climb}} &= \\frac{V_v}{V} + q\\,\\frac{C_{D,0}}{W/S} + \\frac{K}{q}\\,\\frac{W}{S} \\\\[6pt] \\left(\\frac{T}{W}\\right)_{\\text{TO}} &= \\frac{V_{\\text{LOF}}^2}{2\\,g\\,S_G} + q_{\\text{LOF}}\\,\\frac{C_{D,\\text{TO}}}{W/S} + \\mu\\left(1 - \\frac{q_{\\text{LOF}}\\,C_{L,\\text{TO}}}{W/S}\\right) \\end{aligned}",
        texLabel:
          "Thrust-to-weight constraints for constant-velocity level turn, rate of climb, and takeoff ground run",
        explanation:
          "In Gudmundsson's mission constraint formulation, each flight phase is written directly as a required thrust-to-weight ratio across wing loading. Liftoff dynamic pressure q_LOF is evaluated at V_LOF / sqrt(2), and specific excess power P_S is zero for a steady level turn.",
        variables: [
          {
            symbolTex: "T/W",
            meaning: "Required thrust-to-weight ratio",
            units: "dimensionless",
          },
          {
            symbolTex: "q",
            meaning: "Dynamic pressure, 1/2 rho V²",
            units: "lb / ft²",
          },
          {
            symbolTex: "n",
            meaning: "Turn load factor",
            units: "g",
          },
          {
            symbolTex: "V_v",
            meaning: "Vertical climb speed",
            units: "ft / s",
          },
          {
            symbolTex: "S_G",
            meaning: "Takeoff ground-run distance",
            units: "ft",
          },
          {
            symbolTex: "\\mu",
            meaning: "Runway rolling friction coefficient",
            units: "dimensionless",
          },
        ],
      },
      {
        title: "Converting thrust-to-weight to sea-level brake horsepower",
        tex: "P = \\frac{(T/W)\\,W\\,V}{550\\,\\eta_p}, \\qquad P_{\\text{SL}} = \\frac{P}{1.132\\,\\sigma - 0.132}",
        texLabel:
          "Brake horsepower equals thrust-to-weight times weight times speed over 550 times propeller efficiency, normalized to sea level using the piston power lapse factor",
        explanation:
          "Because naturally aspirated piston engines lose power as air density drops with altitude, Ostrich normalizes altitude power requirements back to sea-level equivalent horsepower so all phases can be compared on one scale.",
        variables: [
          {
            symbolTex: "P",
            meaning: "Required shaft power at flight altitude",
            units: "hp",
          },
          {
            symbolTex: "P_{\\text{SL}}",
            meaning: "Equivalent sea-level rated brake horsepower",
            units: "hp",
          },
        ],
      },
    ],
    tradeoffs: [
      {
        heading: "W/P and T/W diagrams point in opposite vertical directions",
        body: "On a power-loading (W/P) diagram, higher values mean less power per pound, so under standard light-aircraft requirements the feasible region sits below all performance curves and to the left of the stall line. On a thrust-to-weight (T/W) diagram, more thrust is upward, so the feasible region sits above the curves.",
      },
      {
        heading: "Farthest right and highest on W/P minimizes wing and engine size",
        body: "Standing against the stall line at the highest power loading still below every curve gives the smallest wing and smallest engine that meet all requirements. Moving slightly inside the boundary adds margin for weight growth or off-nominal aerodynamics.",
      },
      {
        heading: "An empty feasible region signals conflicting requirements",
        body: "When no point satisfies every curve simultaneously, the requirements cannot be met with the current aerodynamic assumptions. You either need higher C_L,max (such as stronger flaps), lower drag, higher aspect ratio, or a relaxed speed or runway target.",
      },
    ],
    references: [
      "Snorri Gudmundsson, General Aviation Aircraft Design: Applied Methods and Procedures (2013), Section 3.2, Eqs. 3-1, 3-2, and 3-6, Fig. 3-5.",
      "Daniel P. Raymer, Aircraft Design: A Conceptual Approach (6th ed.), Chapter 5.",
    ],
    primaryAction: {
      label: "Plot a constraint diagram in Ostrich",
      to: "/projects/create",
    },
    secondaryActions: [
      { label: "Open wing loading calculator", to: "/calculators/wing-loading" },
      { label: "Open stall speed calculator", to: "/calculators/stall-speed" },
      { label: "Browse design gallery", to: "/gallery" },
      { label: "Start a drone study", to: "/drones/create" },
    ],
    relatedSlugs: [
      "size-aircraft-wing",
      "estimate-aircraft-mtow",
      "size-fixed-wing-uav-battery",
    ],
  },
  {
    slug: "size-fixed-wing-uav-battery",
    category: "Drones",
    title: "How to size a fixed-wing UAV battery",
    seoTitle:
      "How to Size a Fixed-Wing UAV Battery — Mass Fraction & Energy Budget — Ostrich",
    seoDescription:
      "Size a fixed-wing electric drone battery using Gundlach mass-fraction closure, drivetrain efficiency, climb and cruise power, headwinds, auxiliary load, and reserve.",
    summary:
      "Calculate battery mass fraction, takeoff mass growth, and phase-by-phase electrical energy for fixed-wing electric drones.",
    whatItAnswers: [
      "Battery sizing determines whether an electric fixed-wing UAV can complete its outbound leg, on-station loiter, climb, and return leg while landing with its required reserve—and how heavy the whole aircraft becomes to carry that pack.",
      "Ostrich evaluates this in two linked ways: a first-estimate linear mass-fraction model from Gundlach Chapter 3 to check weight closure and growth sensitivity, followed by a phase-by-phase electrical energy and power budget over the actual drawn airframe.",
    ],
    equations: [
      {
        title: "Electric drivetrain efficiency product",
        tex: "\\eta_{\\text{total}} = \\eta_p\\,\\eta_{\\text{gear}}\\,\\eta_{\\text{motor}}\\,\\eta_{\\text{esc}}\\,\\eta_{\\text{dist}}",
        texLabel:
          "Total electric propulsion efficiency equals the product of propeller, gearbox, motor, controller, and distribution efficiencies",
        explanation:
          "Every stage between the battery terminals and aerodynamic thrust loses energy. For direct-drive setups without a gearbox, gearbox efficiency is 1.0.",
        variables: [
          {
            symbolTex: "\\eta_p",
            meaning: "Propeller efficiency",
            units: "dimensionless",
          },
          {
            symbolTex: "\\eta_{\\text{gear}}",
            meaning: "Gearbox efficiency (1.0 for direct drive)",
            units: "dimensionless",
          },
          {
            symbolTex: "\\eta_{\\text{motor}}",
            meaning: "Electric motor efficiency",
            units: "dimensionless",
          },
          {
            symbolTex: "\\eta_{\\text{esc}}",
            meaning: "Electronic speed controller efficiency",
            units: "dimensionless",
          },
          {
            symbolTex: "\\eta_{\\text{dist}}",
            meaning: "Power distribution efficiency",
            units: "dimensionless",
          },
        ],
      },
      {
        title: "Battery mass fraction for range or endurance",
        tex: "MF_{\\text{batt}} = \\frac{R\\,g}{e_{\\text{batt}}\\,\\eta_{\\text{total}}\\,\\eta_{\\text{batt}}\\,f_{\\text{usable}}\\,(L/D)}",
        texLabel:
          "Battery mass fraction equals mission distance times gravity divided by specific energy times total drivetrain efficiency times battery efficiency times usable fraction times lift-to-drag ratio",
        explanation:
          "From Gundlach Eqs. 3.52 and 3.54, an electric aircraft keeps constant mass throughout flight, so battery mass fraction scales linearly with distance R (or with endurance times airspeed, E·V). Specific energy in Wh/kg is multiplied by 3,600 to convert to J/kg.",
        variables: [
          {
            symbolTex: "MF_{\\text{batt}}",
            meaning: "Battery mass divided by takeoff mass",
            units: "dimensionless",
          },
          {
            symbolTex: "R",
            meaning: "Mission distance (or endurance times airspeed)",
            units: "m",
          },
          {
            symbolTex: "g",
            meaning: "Standard gravity (9.80665)",
            units: "m / s²",
          },
          {
            symbolTex: "e_{\\text{batt}}",
            meaning: "Battery pack specific energy (1 Wh/kg = 3,600 J/kg)",
            units: "J / kg",
          },
          {
            symbolTex: "\\eta_{\\text{batt}}",
            meaning: "Pack discharge efficiency",
            units: "dimensionless",
          },
          {
            symbolTex: "f_{\\text{usable}}",
            meaning: "Usable depth-of-discharge fraction",
            units: "dimensionless",
          },
          {
            symbolTex: "L/D",
            meaning: "Cruise lift-to-drag ratio",
            units: "dimensionless",
          },
        ],
      },
      {
        title: "Takeoff mass closure and weight escalation factor",
        tex: "W_0 = \\frac{W_{\\text{fixed}}}{1 - \\left(MF_{\\text{struct}} + MF_{\\text{sub}} + MF_{\\text{prop}} + MF_{\\text{batt}}\\right)}, \\qquad \\text{WEF} = \\frac{1}{1 - \\sum MF_i}",
        texLabel:
          "Takeoff mass equals fixed mass divided by one minus the sum of structure, subsystems, propulsion, and battery mass fractions",
        explanation:
          "Fixed mass includes payload and avionics. The weight escalation factor (WEF, Gundlach Eq. 3.19) shows how many kilograms of takeoff mass are added for each extra kilogram of fixed payload. If the scaling fractions reach 1.0, the design cannot close.",
        variables: [
          {
            symbolTex: "W_0",
            meaning: "Total takeoff mass",
            units: "kg",
          },
          {
            symbolTex: "W_{\\text{fixed}}",
            meaning: "Payload, avionics, and other fixed equipment mass",
            units: "kg",
          },
          {
            symbolTex: "MF_{\\text{struct}},\\; MF_{\\text{sub}},\\; MF_{\\text{prop}}",
            meaning: "Structure, subsystems, and propulsion mass fractions",
            units: "dimensionless",
          },
          {
            symbolTex: "\\text{WEF}",
            meaning: "Weight escalation factor",
            units: "kg / kg",
          },
        ],
      },
      {
        title: "Phase-by-phase electrical power and energy budget",
        tex: "\\begin{aligned} P_{\\text{level}} &= \\frac{\\tfrac{1}{2}\\,\\rho\\,V^3\\,S\\left(C_{D,0} + K\\,C_L^2\\right)}{\\eta_p\\,\\eta_{\\text{motor}}\\,\\eta_{\\text{esc}}}, \\qquad P_{\\text{climb}} = P_{\\text{level}} + \\frac{m\\,g\\,V_v}{\\eta_p\\,\\eta_{\\text{motor}}\\,\\eta_{\\text{esc}}} \\\\[6pt] E_{\\text{phase}} &= \\frac{P_{\\text{climb}}\\,t_{\\text{climb}} + P_{\\text{level}}\\,t_{\\text{level}} + P_{\\text{aux}}\\,(t_{\\text{climb}} + t_{\\text{level}})}{\\eta_{\\text{batt}}} \\end{aligned}",
        texLabel:
          "Level and climb electrical power and total phase battery energy including auxiliary electronics power",
        explanation:
          "When evaluating a drawn drone airframe, Ostrich computes zero-lift drag from skin friction and wetted area (C_D,0 = C_fe S_wet / S, Raymer Eq. 12.23), accounts for headwind by reducing ground speed to V - V_wind, adds climb energy and continuous avionics/payload power draw, and checks both remaining energy reserve and continuous pack power limit (W/kg). For VTOL studies with hover time set, hover shaft power is added using actuator-disc momentum theory and hover figure of merit (Gundlach Eq. 8.10).",
        variables: [
          {
            symbolTex: "P_{\\text{level}},\\; P_{\\text{climb}}",
            meaning: "Propulsion electrical power in level flight and climb",
            units: "W",
          },
          {
            symbolTex: "P_{\\text{aux}}",
            meaning: "Continuous autopilot, radio, and payload electrical draw",
            units: "W",
          },
          {
            symbolTex: "V_v",
            meaning: "Vertical climb rate",
            units: "m / s",
          },
          {
            symbolTex: "t_{\\text{climb}},\\; t_{\\text{level}}",
            meaning: "Duration of climb and level flight in the phase",
            units: "h",
          },
          {
            symbolTex: "E_{\\text{phase}}",
            meaning: "Battery energy drawn during the phase",
            units: "Wh",
          },
        ],
      },
    ],
    tradeoffs: [
      {
        heading: "Batteries stay heavy all the way to landing",
        body: "Unlike liquid fuel, a depleted battery weighs the same as a full one. As range increases, battery mass fraction climbs linearly and drives the weight escalation factor rapidly upward once total scaling fractions pass roughly 0.7 to 0.8.",
      },
      {
        heading: "Headwinds and electronics draw penalise slow cruise",
        body: "Flying near best L/D minimises aerodynamic drag, but strong headwinds cut ground speed and raise Wh/km. High continuous payload and avionics power also shifts the best-range airspeed faster than the minimum-drag speed.",
      },
      {
        heading: "Specific energy versus continuous discharge power",
        body: "High-energy lithium-ion packs give more Wh/kg for long fixed-wing cruise, while lithium-polymer packs deliver higher continuous W/kg for steep climbs or VTOL hover. Checking both energy reserve and peak pack power prevents choosing cells that sag or overheat in climb.",
      },
    ],
    references: [
      "Jay Gundlach, Designing Unmanned Aircraft Systems: A Comprehensive Approach (AIAA, 2012), Chapter 3, Eqs. 3.6, 3.7, 3.9, 3.18, 3.19, 3.43, 3.52, and 3.54, Figs. 3.2 and 3.6; Chapter 8, Eq. 8.10.",
      "Daniel P. Raymer, Aircraft Design: A Conceptual Approach (6th ed.), Table 3.1 and Eqs. 12.23 and 12.47.",
    ],
    primaryAction: {
      label: "Size a drone battery in Ostrich",
      to: "/drones/create",
    },
    secondaryActions: [
      { label: "Browse design gallery", to: "/gallery" },
      { label: "Start an aircraft project", to: "/projects/create" },
    ],
    relatedSlugs: [
      "estimate-aircraft-mtow",
      "naca-airfoil-analysis",
      "size-aircraft-wing",
    ],
  },
  {
    slug: "naca-airfoil-analysis",
    category: "Aerodynamics",
    title: "How to generate and analyse NACA airfoils",
    seoTitle:
      "How to Generate and Analyse NACA Airfoils (4-Digit, 5-Digit & NeuralFoil) — Ostrich",
    seoDescription:
      "Learn the closed-form NACA 4-digit and 5-digit thickness and camber equations, thin-airfoil theory integrals, and local viscous 2D polar analysis with NeuralFoil.",
    summary:
      "Generate 4-digit and 5-digit NACA coordinates analytically, compute thin-airfoil properties, and inspect viscous 2D polars.",
    whatItAnswers: [
      "Choosing a wing section sets the airfoil's zero-lift angle, pitching moment, drag bucket, and stall behaviour. For NACA 4-digit and 5-digit families, the surface coordinates are defined by closed-form equations rather than lookup tables, so any valid designation can be generated on demand.",
      "This guide explains how Ostrich builds NACA section coordinates, what thin-airfoil theory derives from the camber line alone, and how Ostrich evaluates viscous lift, profile drag, pitching moment, and boundary-layer transition locally with NeuralFoil.",
    ],
    equations: [
      {
        title: "NACA 4-digit and 5-digit thickness distribution",
        tex: "y_t(x) = 5\\,t\\left(0.2969\\sqrt{x} - 0.1260\\,x - 0.3516\\,x^2 + 0.2843\\,x^3 - 0.1036\\,x^4\\right)",
        texLabel:
          "Half-thickness distribution for NACA 4-digit and 5-digit airfoils with a closed trailing edge",
        explanation:
          "Both the 4-digit and 5-digit families share this thickness envelope, where t is the maximum thickness-to-chord ratio from the last two digits (for example, t = 0.12 for NACA 2412 or NACA 23012). Using -0.1036 for the x⁴ coefficient closes the trailing edge cleanly at x = 1. Ostrich samples 120 cosine-spaced stations per surface so the leading edge is densely resolved.",
        variables: [
          {
            symbolTex: "x",
            meaning: "Chordwise coordinate from leading edge (0) to trailing edge (1)",
            units: "chord fraction",
          },
          {
            symbolTex: "y_t(x)",
            meaning: "Half-thickness measured normal to the camber line",
            units: "chord fraction",
          },
          {
            symbolTex: "t",
            meaning: "Maximum thickness-to-chord ratio",
            units: "dimensionless",
          },
        ],
      },
      {
        title: "NACA 4-digit camber line and surface offsets",
        tex: "y_c(x) = \\begin{cases} \\dfrac{m}{p^2}\\left(2px - x^2\\right), & 0 \\le x < p \\\\[8pt] \\dfrac{m}{(1-p)^2}\\left(1 - 2p + 2px - x^2\\right), & p \\le x \\le 1 \\end{cases}",
        texLabel:
          "Piecewise parabolic camber line for NACA 4-digit airfoils",
        explanation:
          "In a 4-digit designation such as 2412, the first digit gives maximum camber m = 0.02 and the second digit gives its chordwise position p = 0.4. Surface points are offset perpendicular to the camber line at angle theta = arctan(dy_c/dx): upper (x - y_t sin theta, y_c + y_t cos theta) and lower (x + y_t sin theta, y_c - y_t cos theta). Symmetric sections (00xx) have m = 0.",
        variables: [
          {
            symbolTex: "m",
            meaning: "Maximum camber as a fraction of chord",
            units: "chord fraction",
          },
          {
            symbolTex: "p",
            meaning: "Chordwise position of maximum camber",
            units: "chord fraction",
          },
          {
            symbolTex: "y_c(x)",
            meaning: "Mean camber line height",
            units: "chord fraction",
          },
        ],
      },
      {
        title: "NACA 5-digit mean line (standard and reflexed)",
        tex: "c_{l,i} = \\frac{3}{20}\\,L, \\qquad y_c(x) = \\frac{c_{l,i}}{0.3}\\,\\frac{k_1}{6}\\begin{cases} x^3 - 3mx^2 + m^2(3 - m)x, & x < m \\\\[4pt] m^3(1 - x), & x \\ge m \\end{cases}",
        texLabel:
          "NACA 5-digit design lift coefficient and standard cubic-linear mean camber line",
        explanation:
          "In a 5-digit designation such as 23012, the first digit L sets the design lift coefficient (0.3 for L = 2), the second digit selects published table constants (m, k_1) for the camber position, and the third digit is 0 for a standard mean line or 1 for a reflexed mean line (which adds a second constant k_2/k_1 to reduce pitching moment). NACA 6-series sections are defined by a target pressure distribution rather than a shape equation, so they require tabulated coordinates.",
        variables: [
          {
            symbolTex: "L",
            meaning: "First digit of the 5-digit designation",
            units: "integer",
          },
          {
            symbolTex: "c_{l,i}",
            meaning: "Design lift coefficient",
            units: "dimensionless",
          },
          {
            symbolTex: "m,\\; k_1",
            meaning: "Published 5-digit mean-line constants",
            units: "dimensionless",
          },
        ],
      },
      {
        title: "Thin-airfoil theory integrals",
        tex: "\\alpha_{L=0} = -\\frac{1}{\\pi}\\int_0^\\pi \\frac{dy_c}{dx}(\\cos\\theta - 1)\\,d\\theta, \\qquad c_{m,c/4} = \\frac{\\pi}{4}(A_2 - A_1), \\qquad c_{l,\\alpha} = 2\\pi",
        texLabel:
          "Thin-airfoil theory expressions for zero-lift angle of attack, quarter-chord pitching moment coefficient, and lift-curve slope",
        explanation:
          "Changing variables to x = (1 - cos theta)/2 removes the leading-edge singularity and lets Ostrich integrate zero-lift angle and quarter-chord pitching moment directly from the analytic camber slope using Simpson's rule, where A_n = (2/pi) integral of (dy_c/dx) cos(n theta) d theta.",
        variables: [
          {
            symbolTex: "\\alpha_{L=0}",
            meaning: "Zero-lift angle of attack",
            units: "rad (reported in deg)",
          },
          {
            symbolTex: "c_{m,c/4}",
            meaning: "Quarter-chord pitching moment coefficient",
            units: "dimensionless",
          },
          {
            symbolTex: "c_{l,\\alpha}",
            meaning: "Inviscid 2D lift-curve slope",
            units: "1 / rad",
          },
        ],
      },
      {
        title: "Viscous 2D polar prediction with NeuralFoil",
        tex: "(c_l,\\; c_d,\\; c_{m,c/4},\\; x_{\\text{tr,u}},\\; x_{\\text{tr,l}},\\; \\text{conf}) = f_{\\text{NF}}(\\text{Kulfan}_{18},\\; \\alpha,\\; Re,\\; M,\\; N_{\\text{crit}})",
        texLabel:
          "NeuralFoil maps 18 Kulfan shape parameters and flow conditions to lift, drag, moment, transition locations, and confidence",
        explanation:
          "Thin-airfoil theory cannot predict profile drag, boundary-layer transition, or stall. Ostrich bundles a local TypeScript port of the NeuralFoil 0.4.3 small scalar model, which fits 18 Kulfan parameters to the section coordinates and predicts viscous section polars across angle of attack, Reynolds number, Mach number, and amplification factor N_crit with natural transition.",
        variables: [
          {
            symbolTex: "c_l,\\; c_d",
            meaning: "2D section lift and profile drag coefficients",
            units: "dimensionless",
          },
          {
            symbolTex: "x_{\\text{tr,u}},\\; x_{\\text{tr,l}}",
            meaning: "Upper and lower surface transition locations",
            units: "chord fraction",
          },
          {
            symbolTex: "Re,\\; M,\\; N_{\\text{crit}}",
            meaning: "Reynolds number, Mach number, and e^N transition factor",
            units: "dimensionless",
          },
        ],
      },
    ],
    tradeoffs: [
      {
        heading: "Camber increases lift at the cost of nose-down pitching moment",
        body: "Adding camber raises maximum lift coefficient and shifts zero-lift angle negative, allowing lower cruise angle of attack. It also produces a larger nose-down pitching moment that the tail must trim out; reflexed 5-digit sections trade some maximum lift to keep pitching moment near zero for flying wings.",
      },
      {
        heading: "Thickness helps structure and stall, but raises drag",
        body: "Thicker sections (12% to 18%) provide deeper spars, more internal fuel or battery room, and gentler leading-edge stall characteristics, while thinner sections reduce profile drag at higher speeds.",
      },
      {
        heading: "Check Reynolds number and model confidence near stall",
        body: "Small UAV wings fly at much lower Reynolds numbers than crewed aircraft, where laminar separation raises drag and lowers maximum lift. NeuralFoil 0.4.3 training covers roughly ±40°, Mach up to 0.7, and Reynolds numbers from 1,000 to 100 million; always check the confidence score near stall and do not treat 2D section c_l,max alone as the 3D wing stall limit.",
      },
    ],
    references: [
      "Ira H. Abbott and Albert E. von Doenhoff, Theory of Wing Sections, Appendices I–II.",
      "Eastman N. Jacobs, Kenneth E. Ward, and Robert M. Pinkerton, The Characteristics of 78 Related Airfoil Sections from Tests in the Variable-Density Wind Tunnel, NACA Report 460 (4-digit family).",
      "Eastman N. Jacobs, Robert M. Pinkerton, and Harry Greenberg, Tests of Related Forward-Camber Airfoils in the Variable-Density Wind Tunnel, NACA Report 610 (5-digit family).",
      "Peter Sharpe, NeuralFoil 0.4.3 small scalar model (ported locally in neuralfoil-ts).",
    ],
    primaryAction: {
      label: "Analyse an airfoil in Ostrich",
      to: "/projects/create",
    },
    secondaryActions: [
      { label: "Start a drone study", to: "/drones/create" },
      { label: "Browse design gallery", to: "/gallery" },
    ],
    relatedSlugs: [
      "size-aircraft-wing",
      "component-drag-buildup",
      "aircraft-vn-diagram",
    ],
  },
  {
    slug: "aircraft-vn-diagram",
    category: "Structures",
    title: "Aircraft and UAV V-n diagram: manoeuvre and gust flight envelope",
    seoTitle: "Aircraft and UAV V-n Diagram Calculator and Method — Ostrich",
    seoDescription:
      "Plot manoeuvre and FAR 23 Pratt-gust V-n flight envelopes for general aviation aircraft and fixed-wing UAVs, including stall speed, corner speed VA, dive speed VD, and governing limit load factor.",
    summary:
      "Plot the positive and negative manoeuvre boundaries alongside FAR 23 Pratt vertical gust lines to find the governing limit and ultimate structural load factors.",
    whatItAnswers: [
      "Every wing spar, carry-through structure, and tail attachment must be sized for the highest aerodynamic load the airframe will see in flight. A V-n diagram maps equivalent airspeed on the horizontal axis against normal load factor n (lift divided by weight) on the vertical axis, showing both aerodynamic stall limits and structural strength limits on one chart.",
      "This calculation answers the stall speed VS, corner (manoeuvring) speed VA, design dive speed VD, Pratt gust alleviation factor Kg, gust load factors at cruise and dive, and whether pilot/autopilot manoeuvres or atmospheric turbulence set the governing structural limit load factor and 1.5x ultimate load factor.",
    ],
    equations: [
      {
        title: "Aerodynamic stall boundary parabola",
        tex: "n_{\\text{stall}}(V) = \\frac{\\frac{1}{2}\\,\\rho_0\\,V^2\\,S\\,C_{L,\\max}}{W} = \\frac{\\rho_0\\,C_{L,\\max}}{2\\,(W/S)}\\,V^2",
        texLabel:
          "Maximum aerodynamic load factor equals half sea-level air density times airspeed squared times wing area times maximum lift coefficient divided by weight",
        explanation:
          "Below the manoeuvring speed VA, the wing stalls before reaching the structural limit load factor. The same parabolic form applies in inverted flight using the negative maximum lift coefficient CL,max,neg (typically around -0.75 times positive CL,max for cambered sections).",
        variables: [
          {
            symbolTex: "n_{\\text{stall}}",
            meaning: "Maximum load factor before aerodynamic stall",
            units: "g (dimensionless)",
          },
          {
            symbolTex: "\\rho_0",
            meaning: "Sea-level standard air density (1.225 kg/m³)",
            units: "kg / m³",
          },
          {
            symbolTex: "V",
            meaning: "Equivalent airspeed",
            units: "m / s",
          },
          {
            symbolTex: "W / S",
            meaning: "Wing loading (weight per unit reference wing area)",
            units: "N / m²",
          },
          {
            symbolTex: "C_{L,\\max}",
            meaning: "Clean positive (or negative) maximum lift coefficient",
            units: "dimensionless",
          },
        ],
      },
      {
        title: "Stall speed, corner speed, and FAR 23 normal-category floor",
        tex: "V_S = \\sqrt{\\frac{2\\,(W/S)}{\\rho_0\\,C_{L,\\max}}}, \\qquad V_A = V_S\\sqrt{n_{\\text{lim},+}}, \\qquad n_{\\min} = \\min\\!\\left(3.8,\\; 2.1 + \\frac{24000}{W_{\\text{lb}} + 10000}\\right)",
        texLabel:
          "Stall speed, corner manoeuvring speed, and FAR 23.337 minimum positive limit load factor",
        explanation:
          "Corner speed VA is where the positive stall parabola meets the horizontal positive limit load factor n_lim,+. Below VA, full pitch deflection stalls the wing before overstressing the structure. Under 14 CFR §23.337, normal-category aeroplanes require at least n_min positive limit load (capped at 3.8 g for light aircraft) and at least -0.4 times the positive limit in negative g.",
        variables: [
          {
            symbolTex: "V_S",
            meaning: "1 g clean stall speed at sea level",
            units: "m / s",
          },
          {
            symbolTex: "V_A",
            meaning: "Design manoeuvring (corner) speed",
            units: "m / s",
          },
          {
            symbolTex: "n_{\\text{lim},+}",
            meaning: "Design positive manoeuvre limit load factor",
            units: "g",
          },
          {
            symbolTex: "W_{\\text{lb}}",
            meaning: "Maximum takeoff weight in pounds-force",
            units: "lbf",
          },
        ],
      },
      {
        title: "Pratt gust alleviation factor and gust load increment",
        tex: "\\mu_g = \\frac{2\\,(W/S)_{\\text{mass}}}{\\rho_0\\,\\bar{c}\\,C_{L_\\alpha}}, \\qquad K_g = \\frac{0.88\\,\\mu_g}{5.3 + \\mu_g}, \\qquad n_{\\text{gust}} = 1 \\pm \\frac{K_g\\,U_{de}\\,V\\,C_{L_\\alpha}\\,\\rho_0}{2\\,(W/S)_{\\text{force}}}",
        texLabel:
          "Aeroplane mass ratio, Pratt gust alleviation factor Kg, and vertical gust load factor increment",
        explanation:
          "A vertical gust changes angle of attack by approximately Ude/V. Because the aircraft begins accelerating vertically as it enters the gust, the Pratt alleviation factor Kg reduces the peak load increment below the rigid sharp-edged value. Standard 14 CFR §23.333 derived gust velocities at sea level are Ude = 15.24 m/s (50 ft/s) at cruise speed VC and 7.62 m/s (25 ft/s) at dive speed VD. The 3D wing lift-curve slope CL_alpha is estimated from aspect ratio via the Helmbold/Polhamus relation or Ostrich's browser Vortex Lattice solver.",
        variables: [
          {
            symbolTex: "\\mu_g",
            meaning: "Aeroplane mass ratio",
            units: "dimensionless",
          },
          {
            symbolTex: "\\bar{c}",
            meaning: "Wing mean aerodynamic chord",
            units: "m",
          },
          {
            symbolTex: "C_{L_\\alpha}",
            meaning: "3D wing lift-curve slope",
            units: "1 / rad",
          },
          {
            symbolTex: "K_g",
            meaning: "Pratt gust alleviation factor",
            units: "dimensionless",
          },
          {
            symbolTex: "U_{de}",
            meaning: "Derived equivalent vertical gust velocity",
            units: "m / s",
          },
        ],
      },
      {
        title: "Governing limit and ultimate structural load factor",
        tex: "n_{\\text{gov}} = \\max\\!\\left(n_{\\text{lim},+},\\; n_{\\text{gust},V_C,+},\\; n_{\\text{gust},V_D,+}\\right), \\qquad n_{\\text{ult}} = 1.5\\,n_{\\text{gov}}",
        texLabel:
          "Governing positive limit load factor and 1.5 times ultimate structural load factor",
        explanation:
          "The structure must carry the governing limit load factor without permanent yielding and the 1.5x ultimate load factor without failure. Low-wing-loading UAVs frequently experience higher positive and negative gust load factors than their nominal 3.8 g manoeuvre limit.",
        variables: [
          {
            symbolTex: "n_{\\text{gov}}",
            meaning: "Governing positive limit load factor",
            units: "g",
          },
          {
            symbolTex: "n_{\\text{ult}}",
            meaning: "Ultimate structural design load factor (1.5 safety factor)",
            units: "g",
          },
        ],
      },
    ],
    tradeoffs: [
      {
        heading: "Low wing loading makes gusts govern over manoeuvres",
        body: "Because gust load increment scales inversely with wing loading, lightly loaded mapping UAVs and sailplanes often see gust loads above 4.5 g to 6 g in a 15.24 m/s gust even when manoeuvres are limited to 3.8 g. Raising wing loading or lowering aspect ratio reduces gust sensitivity at the cost of higher stall speed or induced drag.",
      },
      {
        heading: "Higher dive speed expands the structural box",
        body: "FAR 23 typically sets dive speed VD at 1.40 times cruise speed VC (while small UAVs often use 1.25 to 1.40). A larger VD/VC margin protects against inadvertent overspeed in a descent, but increases dynamic pressure at dive and raises dive gust loads and aeroelastic flutter requirements.",
      },
      {
        heading: "Corner speed VA must stay below dive speed VD",
        body: "If a very high limit load factor or very low CL,max pushes corner speed VA past dive speed VD, the wing cannot aerodynamically pull the structural limit before exceeding redline airspeed.",
      },
    ],
    references: [
      "14 CFR §23.333 (Flight envelope), §23.335 (Design airspeeds), §23.337 (Limit maneuvering load factors), and §23.341 (Gust load factors).",
      "Daniel P. Raymer, Aircraft Design: A Conceptual Approach (6th ed.), Section 14.3 (Flight Loads and V-n Diagram).",
      "Andy J. Keane, Andras Sobester, and James P. Scanlan, Small Unmanned Fixed-wing Aircraft Design: A Practical Approach (2017), Section 11.3.",
    ],
    primaryAction: {
      label: "Run V-n diagram in an aircraft project",
      to: "/projects/create",
    },
    secondaryActions: [
      { label: "Verify a drone flight envelope", to: "/drones/create" },
      { label: "Open stall speed calculator", to: "/calculators/stall-speed" },
      { label: "Browse 3D design gallery", to: "/gallery" },
    ],
    relatedSlugs: [
      "size-aircraft-wing",
      "component-drag-buildup",
      "size-fixed-wing-uav-battery",
    ],
  },
  {
    slug: "component-drag-buildup",
    category: "Aerodynamics",
    title: "Aircraft and UAV component drag build-up (CD,0)",
    seoTitle:
      "Aircraft and UAV Component Drag Build-Up (CD0) Calculator — Ostrich",
    seoDescription:
      "Calculate zero-lift parasite drag coefficient (CD0) component by component using mixed Blasius/Prandtl-Schlichting skin friction, Raymer form factors, interference factors, and UAV rotor and gimbal drag.",
    summary:
      "Build zero-lift parasite drag (CD,0) from component wetted areas, Reynolds-dependent skin friction, thickness and fineness form factors, interference factors, and miscellaneous drag.",
    whatItAnswers: [
      "Zero-lift parasite drag coefficient (CD,0) sets cruise power, maximum airspeed, climb margin, and battery or fuel endurance. Relying on a single guessed equivalent skin-friction number hides which part of the airframe actually drives drag.",
      "This method sums skin friction, pressure form drag, and interference drag across the wing, fuselage, empennage, landing gear, and UAV-specific components such as external camera gimbals and stopped VTOL lift propellers, then applies a leakage and protuberance allowance to obtain total CD,0 and equivalent skin-friction coefficient Cfe.",
    ],
    equations: [
      {
        title: "Component drag build-up summation",
        tex: "C_{D,0} = (1 + f_{\\text{misc}})\\left[\\frac{1}{S_{\\text{ref}}}\\sum_c C_{f,c}\\,FF_c\\,Q_c\\,S_{\\text{wet},c} + \\sum_m C_{D\\pi,m}\\,Q_m\\,\\frac{A_{\\text{front},m}}{S_{\\text{ref}}}\\right]",
        texLabel:
          "Total zero-lift drag coefficient equals one plus leakage fraction times the sum of component friction-form-interference drag and miscellaneous frontal drag over reference wing area",
        explanation:
          "Each streamlined component contributes proportionally to its wetted area ratio Swet/Sref, flat-plate skin-friction coefficient Cf evaluated at its own characteristic Reynolds number, form factor FF for pressure drag due to thickness or fineness, and interference factor Q for junction flow.",
        variables: [
          {
            symbolTex: "C_{D,0}",
            meaning: "Total zero-lift parasite drag coefficient",
            units: "dimensionless",
          },
          {
            symbolTex: "C_{f,c}",
            meaning: "Mixed laminar-turbulent flat-plate skin friction coefficient",
            units: "dimensionless",
          },
          {
            symbolTex: "FF_c",
            meaning: "Component pressure-drag form factor",
            units: "dimensionless",
          },
          {
            symbolTex: "Q_c",
            meaning: "Component interference factor",
            units: "dimensionless",
          },
          {
            symbolTex: "S_{\\text{wet},c} / S_{\\text{ref}}",
            meaning: "Component wetted area divided by wing reference area",
            units: "dimensionless",
          },
          {
            symbolTex: "f_{\\text{misc}}",
            meaning: "Leakage, control gaps, and protuberance allowance",
            units: "fraction",
          },
        ],
      },
      {
        title: "Mixed laminar (Blasius) and turbulent (Prandtl-Schlichting) skin friction",
        tex: "C_{f,\\text{lam}} = \\frac{1.328}{\\sqrt{Re}}, \\qquad C_{f,\\text{turb}} = \\frac{0.455}{(\\log_{10} Re)^{2.58}\\,(1 + 0.144\\,M^2)^{0.65}}, \\qquad C_f = x_{\\text{lam}}\\,C_{f,\\text{lam}} + (1 - x_{\\text{lam}})\\,C_{f,\\text{turb}}",
        texLabel:
          "Blasius laminar skin friction, Prandtl-Schlichting turbulent skin friction with compressibility correction, and laminar-fraction weighted blend",
        explanation:
          "Reynolds number Re = rho * V * L / mu is evaluated from ISA density and Sutherland dynamic viscosity using mean chord for wings/tails and total length for fuselages. Small composite UAV wings flying at Re = 150,000 to 400,000 typically sustain 15% to 40% laminar run, whereas riveted metal light-aircraft wings often transition near 10%.",
        variables: [
          {
            symbolTex: "Re",
            meaning: "Component Reynolds number at cruise airspeed and altitude",
            units: "dimensionless",
          },
          {
            symbolTex: "M",
            meaning: "Cruise Mach number",
            units: "dimensionless",
          },
          {
            symbolTex: "x_{\\text{lam}}",
            meaning: "Laminar boundary-layer fraction of chord or length",
            units: "fraction (0 to 1)",
          },
        ],
      },
      {
        title: "Lifting-surface and fuselage form factors (Raymer Eqs. 12.30–12.31)",
        tex: "FF_{\\text{surface}} = \\left[1 + \\frac{0.6}{(x/c)_m}\\left(\\frac{t}{c}\\right) + 100\\left(\\frac{t}{c}\\right)^4\\right]\\max\\!\\left(1,\\; 1.34\\,M^{0.18}(\\cos\\Lambda_m)^{0.28}\\right), \\qquad FF_{\\text{body}} = 1 + \\frac{60}{f^3} + \\frac{f}{400}",
        texLabel:
          "Raymer lifting-surface form factor from thickness ratio and sweep, and fuselage form factor from fineness ratio",
        explanation:
          "Thicker airfoils and stubby fuselages with low fineness ratio f = L / D experience stronger adverse pressure gradients and higher pressure drag. Conventional empennages use interference Q = 1.04, V-tails use Q = 1.03, and twin-boom H-tails use Q = 1.08 (Raymer p. 425).",
        variables: [
          {
            symbolTex: "t / c",
            meaning: "Airfoil maximum thickness-to-chord ratio",
            units: "dimensionless",
          },
          {
            symbolTex: "(x/c)_m",
            meaning: "Chordwise location of maximum thickness (typically 0.30)",
            units: "chord fraction",
          },
          {
            symbolTex: "\\Lambda_m",
            meaning: "Sweep angle of maximum-thickness line",
            units: "deg",
          },
          {
            symbolTex: "f = L / D_{\\text{eq}}",
            meaning: "Fuselage fineness ratio",
            units: "dimensionless",
          },
        ],
      },
      {
        title: "Protuberances, fixed landing gear, and stopped VTOL lift rotors",
        tex: "\\Delta C_{D,0,\\text{gear}} = \\frac{1.2\\times 1.4\\,A_{\\text{gear}}}{S_{\\text{ref}}}, \\qquad \\Delta C_{D,0,\\text{gimbal}} = \\frac{0.5\\,A_{\\text{gimbal}}}{S_{\\text{ref}}}, \\qquad \\Delta C_{D,0,\\text{rotors}} = \\frac{1.1\\,N_r\\,(0.035\\,A_{\\text{disc}})}{S_{\\text{ref}}}",
        texLabel:
          "Incremental zero-lift drag contributions from fixed landing gear, semi-faired external camera gimbals, and stopped VTOL lift propellers",
        explanation:
          "Non-streamlined items are evaluated on their frontal area rather than wetted area. On quadplane VTOL UAVs, four stopped lift propellers and their booms routinely add 20% to 35% of total cruise parasite drag unless blades fold or align cleanly with the freestream.",
        variables: [
          {
            symbolTex: "A_{\\text{gear}},\\; A_{\\text{gimbal}}",
            meaning: "Frontal projected area of fixed gear or external payload",
            units: "m²",
          },
          {
            symbolTex: "N_r,\\; A_{\\text{disc}}",
            meaning: "Number of stopped lift rotors and single rotor disc area",
            units: "count, m²",
          },
        ],
      },
    ],
    tradeoffs: [
      {
        heading: "Wetted area ratio drives baseline drag more than small airfoil changes",
        body: "For a clean aircraft, total wetted area divided by wing reference area (Swet/Sref) is typically 4 to 6. Shaving fuselage cross-section or tail boom diameter often saves more cruise drag than switching between two similar 12% airfoils.",
      },
      {
        heading: "Fixed gear, gimbals, and stopped VTOL rotors dominate drag budgets",
        body: "A single unfaired camera turret or four stopped VTOL lift propellers can contribute as much drag as the entire fuselage. Check component shares before optimizing wing laminar flow.",
      },
      {
        heading: "Low Reynolds numbers raise UAV skin friction sharply",
        body: "Because Cf rises as Reynolds number drops, a 2 m fixed-wing drone cruising at 22 m/s has roughly double the skin-friction coefficient of a general aviation aircraft, making surface smoothness and laminar preservation especially valuable.",
      },
    ],
    references: [
      "Daniel P. Raymer, Aircraft Design: A Conceptual Approach (6th ed.), Chapter 12 (Eqs. 12.16, 12.30, 12.31, Sections 12.5.3 and 12.5.9, Table 12.6, pp. 425–430).",
      "Snorri Gudmundsson, General Aviation Aircraft Design: Applied Methods and Procedures (2013), Chapter 15 (Drag Analysis, pp. 681–685).",
      "Jay Gundlach, Designing Unmanned Aircraft Systems: A Comprehensive Approach (AIAA, 2012), Chapter 5 (Section 5.4 and VTOL rotor drag).",
    ],
    primaryAction: {
      label: "Run full drag build-up in an aircraft project",
      to: "/projects/create",
    },
    secondaryActions: [
      { label: "Check drone drag build-up", to: "/drones/create" },
      { label: "Read constraint diagram guide", to: "/guides/read-constraint-diagram" },
      { label: "Browse 3D design gallery", to: "/gallery" },
    ],
    relatedSlugs: [
      "read-constraint-diagram",
      "size-aircraft-wing",
      "size-fixed-wing-uav-battery",
    ],
  },
];

const GUIDES_BY_SLUG = new Map<string, Guide>(
  GUIDES.map((guide) => [guide.slug, guide])
);

export function getGuideBySlug(slug: string): Guide | undefined {
  return GUIDES_BY_SLUG.get(slug);
}
