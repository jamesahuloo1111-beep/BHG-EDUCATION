// server.ts
import crypto4 from "node:crypto";
import fs4 from "node:fs";
import http from "node:http";
import path4 from "node:path";
import { fileURLToPath } from "node:url";
import { Type as Type2 } from "@google/genai";
import dotenv from "dotenv";
import express from "express";

// src/server/db.ts
import crypto2 from "node:crypto";
import fs2 from "node:fs";
import path2 from "node:path";

// src/server/seedData.ts
var SEED_COURSES = [
  {
    id: "bece-core-math",
    title: "BECE Core Mathematics Mastery",
    subtitle: "Complete JHS 1\u20133 syllabus from Number Bases and Algebraic Expressions to Plane Geometry and Statistics.",
    subject: "Mathematics",
    level: "JHS / BECE",
    category: "core",
    instructorName: "Emmanuel K. Mensah",
    instructorCredential: "M.Ed. Mathematics Education \xB7 11 Years BECE Chief Examiner Prep",
    durationWeeks: 12,
    coverKey: "math",
    outcomes: [
      "Solve linear equations, inequalities, and simultaneous systems with speed and accuracy",
      "Apply geometric theorems for angles, triangles, bearings, and mensuration",
      "Interpret bar charts, pie charts, mean, median, and probability problems in Section B",
      "Master past BECE Section A & Section B timed marking scheme strategies"
    ],
    createdAt: "2026-01-10T09:00:00.000Z",
    modules: [
      {
        id: "math-mod-1",
        title: "Module 1: Number Operations & Algebraic Foundations",
        description: "Build speed with sets, fractions, indices, and linear algebraic manipulation.",
        lessons: [
          {
            id: "math-les-1",
            title: "1.1 Sets, Venn Diagrams & Two-Set Word Problems",
            type: "video_lesson",
            durationMinutes: 28,
            isFreePreview: true,
            summary: "Translate word problems into two-set Venn diagrams and verify n(A \u222A B) = n(A) + n(B) \u2212 n(A \u2229 B).",
            keyFormulas: [
              "n(U) = n(A \u222A B) + n((A \u222A B)')",
              "n(A \u222A B) = n(A) + n(B) \u2212 n(A \u2229 B)",
              "Only A = n(A) \u2212 n(A \u2229 B)"
            ],
            slides: [
              {
                title: "1. Identify the Universal Set U",
                keyPoint: "Read the total number of students or items first, and note how many belong to neither set.",
                workedExample: "In a class of 40 students, 25 study French, 20 study Ga, and 5 study neither. Total in (F \u222A G) = 40 \u2212 5 = 35."
              },
              {
                title: "2. Solve for the Intersection x",
                keyPoint: 'Let x = n(A \u2229 B). Express each "only" region as n(A) \u2212 x and n(B) \u2212 x before summing.',
                workedExample: "(25 \u2212 x) + x + (20 \u2212 x) = 35  =>  45 \u2212 x = 35  =>  x = 10 students study both."
              },
              {
                title: "3. Check Every Region Sums to n(U)",
                keyPoint: "Always add Only A + Both + Only B + Neither to verify your answer matches the total.",
                workedExample: "15 (French only) + 10 (Both) + 10 (Ga only) + 5 (Neither) = 40. Verified."
              }
            ],
            contentMarkdown: [
              "Venn diagram problems appear in nearly every BECE Section B paper. Precision comes from labeling every region clearly before writing a single equation.",
              "Start by subtracting any elements outside both circles (neither A nor B) from the universal set n(U). That remainder equals n(A \u222A B).",
              'Next, assign x to the overlapping intersection n(A \u2229 B). Express the "A only" crescent as n(A) \u2212 x, and the "B only" crescent as n(B) \u2212 x, then equate the sum of all regions inside the circles to n(A \u222A B).'
            ]
          },
          {
            id: "math-les-2",
            title: "1.2 Linear Equations, Fractions & Change of Subject",
            type: "reading",
            durationMinutes: 25,
            summary: "Eliminate denominators cleanly using the LCM and isolate variables without sign errors.",
            keyFormulas: [
              "ax + b = cx + d  =>  (a \u2212 c)x = d \u2212 b",
              "Multiply every term by the LCM of denominators first"
            ],
            contentMarkdown: [
              "When solving linear equations with fractions, find the Lowest Common Multiple (LCM) of all denominators and multiply EVERY term on both sides by that LCM.",
              "Watch closely for minus signs in front of a fraction bar: treat the numerator as if wrapped in brackets so \u2212(x \u2212 3) becomes \u2212x + 3.",
              "For change of subject, reverse the order of operations (undo addition/subtraction, then multiplication/division, then powers/roots)."
            ]
          },
          {
            id: "math-les-3",
            title: "1.3 Checkpoint Quiz: Sets & Algebra",
            type: "quiz",
            durationMinutes: 15,
            summary: "Timed 5-question BECE standard assessment covering Venn diagrams, indices, and linear equations.",
            contentMarkdown: [
              "Complete all five questions below. Your score is recorded immediately to your B.H.G student progress report with full step-by-step explanations."
            ],
            quizQuestions: [
              {
                id: "mq-1",
                prompt: "In a class of 50 students, 32 offer Mathematics, 28 offer Science, and 6 offer neither. How many students offer both subjects?",
                options: ["10", "14", "16", "22"],
                correctIndex: 2,
                explanation: "Students offering at least one = 50 \u2212 6 = 44. Using n(M \u222A S) = 32 + 28 \u2212 x = 44 gives 60 \u2212 x = 44, so x = 16."
              },
              {
                id: "mq-2",
                prompt: "Solve for x: (2x \u2212 1) / 3 = (x + 2) / 2",
                options: ["x = 4", "x = 8", "x = 5", "x = 2"],
                correctIndex: 1,
                explanation: "Multiply both sides by 6 (LCM of 3 and 2): 2(2x \u2212 1) = 3(x + 2) => 4x \u2212 2 = 3x + 6 => x = 8."
              },
              {
                id: "mq-3",
                prompt: "Simplify (3^4 \xD7 3^2) / 3^3.",
                options: ["3^3", "3^5", "3^9", "9"],
                correctIndex: 0,
                explanation: "Add indices in the numerator (4 + 2 = 6), then subtract the denominator index (6 \u2212 3 = 3), giving 3^3 = 27."
              },
              {
                id: "mq-4",
                prompt: "Make r the subject of the formula A = \u03C0r^2 (for r > 0).",
                options: ["r = A / \u03C0", "r = \u221A(A / \u03C0)", "r = (\u221AA) / \u03C0", "r = A\u03C0"],
                correctIndex: 1,
                explanation: "Divide both sides by \u03C0 to get r^2 = A / \u03C0, then take the positive square root: r = \u221A(A / \u03C0)."
              },
              {
                id: "mq-5",
                prompt: "Expand and simplify: 3(2y \u2212 5) \u2212 2(y \u2212 4).",
                options: ["4y \u2212 7", "4y \u2212 23", "8y \u2212 7", "4y + 7"],
                correctIndex: 0,
                explanation: "3(2y \u2212 5) = 6y \u2212 15 and \u22122(y \u2212 4) = \u22122y + 8. Combining gives (6y \u2212 2y) + (\u221215 + 8) = 4y \u2212 7."
              }
            ]
          }
        ]
      },
      {
        id: "math-mod-2",
        title: "Module 2: Plane Geometry, Bearings & Mensuration",
        description: "Master angle properties, triangle theorems, area/volume formulas, and scale bearings.",
        lessons: [
          {
            id: "math-les-4",
            title: "2.1 Parallel Lines, Polygons & Exterior Angle Theorems",
            type: "video_lesson",
            durationMinutes: 30,
            summary: "Use alternate, corresponding, co-interior, and polygon sum formulas to find missing angles.",
            keyFormulas: [
              "Sum of interior angles of an n-sided polygon = (n \u2212 2) \xD7 180\xB0",
              "Sum of exterior angles of any convex polygon = 360\xB0",
              "Each exterior angle of a regular polygon = 360\xB0 / n"
            ],
            slides: [
              {
                title: "1. Parallel Line Angle Pairs",
                keyPoint: "Identify F-angles (corresponding, equal), Z-angles (alternate, equal), and C-angles (co-interior, sum to 180\xB0).",
                workedExample: "If a transversal cuts parallel lines and one interior angle is 68\xB0, its co-interior partner is 180\xB0 \u2212 68\xB0 = 112\xB0."
              },
              {
                title: "2. Polygon Interior vs Exterior Shortcut",
                keyPoint: "Whenever a question gives the interior angle of a regular polygon, convert to the exterior angle first (180\xB0 \u2212 interior), then divide 360\xB0 by it.",
                workedExample: "If each interior angle is 144\xB0, exterior angle = 180\xB0 \u2212 144\xB0 = 36\xB0. Number of sides n = 360\xB0 / 36\xB0 = 10 (decagon)."
              }
            ],
            contentMarkdown: [
              'Geometry marks in BECE are earned by stating your geometric reason in brackets beside each calculation (e.g., "angles on a straight line", "alternate angles").',
              "For regular polygons, finding the exterior angle first almost always avoids large arithmetic and cuts calculation time in half."
            ]
          },
          {
            id: "math-les-5",
            title: "2.2 Mensuration Problem Set (Assignment)",
            type: "assignment",
            durationMinutes: 35,
            summary: "Show full working for cylinder volume, sector area, and polygon angles for tutor grading.",
            assignmentPrompt: "Solve both parts clearly showing all steps:\n1. A cylindrical water tank has radius 7 cm and height 20 cm. Taking \u03C0 = 22/7, calculate (a) its curved surface area and (b) its volume in cm\xB3.\n2. The interior angles of a pentagon are x\xB0, (x + 15)\xB0, (2x \u2212 10)\xB0, 110\xB0, and 125\xB0. Find the value of x.",
            contentMarkdown: [
              "Write out your complete step-by-step working in the submission box below. Your B.H.G Mathematics tutor will review your method, units, and accuracy and return written feedback."
            ]
          }
        ]
      }
    ]
  },
  {
    id: "bece-integrated-science",
    title: "Integrated Science & Lab Foundations",
    subtitle: "Biology, Chemistry, Physics, and Agricultural Science unified around practical observation and BECE Section B.",
    subject: "Integrated Science",
    level: "JHS / BECE",
    category: "core",
    instructorName: "Dr. Akosua Boateng",
    instructorCredential: "B.Sc. Biochemistry, PGDE \xB7 Senior Science Curriculum Lead",
    durationWeeks: 10,
    coverKey: "science",
    outcomes: [
      "Explain cell structure, osmosis, photosynthesis, and human circulatory/respiratory systems",
      "Balance simple chemical equations and distinguish acids, bases, and neutralization salts",
      "Apply Ohm\u2019s law, work-energy equations, and density measurements in lab scenarios",
      "Answer structured agricultural & environmental science practical questions"
    ],
    createdAt: "2026-01-14T10:00:00.000Z",
    modules: [
      {
        id: "sci-mod-1",
        title: "Module 1: Living Cells, Photosynthesis & Matter",
        description: "Connect plant vascular structure, cellular energy, and chemical properties of matter.",
        lessons: [
          {
            id: "sci-les-1",
            title: "1.1 Plant & Animal Cells, Xylem & Phloem Transport",
            type: "video_lesson",
            durationMinutes: 26,
            isFreePreview: true,
            summary: "Compare plant vs animal organelles and trace how xylem and phloem move water and sugars.",
            keyFormulas: [
              "Photosynthesis: 6CO\u2082 + 6H\u2082O \u2014(light, chlorophyll)\u2192 C\u2086H\u2081\u2082O\u2086 + 6O\u2082",
              "Aerobic Respiration: C\u2086H\u2081\u2082O\u2086 + 6O\u2082 \u2192 6CO\u2082 + 6H\u2082O + Energy (ATP)"
            ],
            slides: [
              {
                title: "1. Organelles Unique to Plant Cells",
                keyPoint: "Plant cells possess a rigid cellulose cell wall, chloroplasts for photosynthesis, and a large central vacuole.",
                workedExample: "When placed in pure water, a plant cell becomes turgid without bursting because the cell wall resists outward pressure."
              },
              {
                title: "2. Vascular Bundles: Xylem vs Phloem",
                keyPoint: "Xylem transports water and mineral salts upward from roots to leaves; Phloem translocates manufactured sugars in both directions.",
                workedExample: "Ringing (girdling) a stem removes the phloem bark and stops sugar flow to roots while xylem water flow continues."
              }
            ],
            contentMarkdown: [
              "Every living organism is built from cells. In examinations, compare plant and animal cells by listing shared structures (nucleus, cytoplasm, cell membrane, mitochondria) separately from plant-only features (cell wall, chloroplast, permanent large vacuole).",
              "Xylem vessels are dead hollow tubes strengthened with lignin for upward transpiration pull, whereas phloem sieve tubes are living cells that carry sucrose from leaves to growing buds and storage roots."
            ]
          },
          {
            id: "sci-les-2",
            title: "1.2 Acids, Bases, Indicators & Neutralization",
            type: "reading",
            durationMinutes: 22,
            summary: "Identify pH ranges, litmus behavior, and salt + water products of neutralization reactions.",
            keyFormulas: [
              "Acid + Base \u2192 Salt + Water",
              "HCl(aq) + NaOH(aq) \u2192 NaCl(aq) + H\u2082O(l)"
            ],
            contentMarkdown: [
              "Acids taste sour, turn blue litmus paper red, and have a pH below 7. Bases (alkalis when soluble in water) feel soapy, turn red litmus blue, and have a pH above 7.",
              "Neutralization occurs when an acid reacts with a base to form a salt and water\u2014used practically when treating acidic farm soils with slaked lime (calcium hydroxide) or soothing indigestion with magnesium hydroxide."
            ]
          },
          {
            id: "sci-les-3",
            title: "1.3 Science Assessment Quiz",
            type: "quiz",
            durationMinutes: 15,
            summary: "Check mastery of cellular organelles, vascular transport, and acid-base chemistry.",
            contentMarkdown: ["Answer all five questions carefully. Explanations appear immediately after submission."],
            quizQuestions: [
              {
                id: "sq-1",
                prompt: "Which organelle is responsible for releasing energy during aerobic respiration?",
                options: ["Chloroplast", "Mitochondrion", "Cell wall", "Vacuole"],
                correctIndex: 1,
                explanation: "Mitochondria are the powerhouse of both plant and animal cells where glucose reacts with oxygen to release ATP energy."
              },
              {
                id: "sq-2",
                prompt: "Which tissue transports dissolved mineral salts from the roots to the leaves of a flowering plant?",
                options: ["Phloem", "Epidermis", "Xylem", "Cambium"],
                correctIndex: 2,
                explanation: "Xylem conducts water and dissolved mineral salts upward from the root hairs to the leaves."
              },
              {
                id: "sq-3",
                prompt: "A solution turns red litmus paper blue and has a pH of 11. The solution is:",
                options: ["Strongly acidic", "Neutral", "Alkaline (basic)", "An organic ester"],
                correctIndex: 2,
                explanation: "pH values above 7 are basic/alkaline, and alkalis turn red litmus paper blue."
              },
              {
                id: "sq-4",
                prompt: "What are the products when hydrochloric acid reacts completely with sodium hydroxide?",
                options: ["Sodium chloride and hydrogen gas", "Sodium chloride and water", "Sodium carbonate and water", "Chlorine gas and water"],
                correctIndex: 1,
                explanation: "Neutralization between an acid and a metal hydroxide always produces a salt (NaCl) and water (H\u2082O)."
              }
            ]
          }
        ]
      }
    ]
  },
  {
    id: "bece-english-mastery",
    title: "English Language, Comprehension & Essay Craft",
    subtitle: "Elevate grammar, concord, formal/informal letter structure, and vivid narrative composition for BECE & SHS.",
    subject: "English Language",
    level: "JHS / BECE",
    category: "core",
    instructorName: "Grace Osei-Tutu",
    instructorCredential: "M.A. Applied Linguistics \xB7 Literature & Rhetoric Specialist",
    durationWeeks: 10,
    coverKey: "english",
    outcomes: [
      "Write high-scoring formal letters, articles, and narrative essays with clear paragraphing",
      "Eliminate subject-verb concord and tense sequence errors in objective tests",
      "Answer inference and literary device questions accurately in comprehension passages"
    ],
    createdAt: "2026-01-18T11:00:00.000Z",
    modules: [
      {
        id: "eng-mod-1",
        title: "Module 1: Grammar, Concord & Formal Composition",
        description: "Build impeccable sentence mechanics and persuasive formal writing structure.",
        lessons: [
          {
            id: "eng-les-1",
            title: "1.1 Rules of Concord & Subject-Verb Agreement",
            type: "video_lesson",
            durationMinutes: 24,
            isFreePreview: true,
            summary: 'Navigate collective nouns, "neither...nor", and intervening prepositional phrases without error.',
            keyFormulas: [
              "Neither the teacher nor the students WERE late (verb agrees with nearest subject)",
              "Each of the candidates HAS an index number (indefinite singular subject)"
            ],
            slides: [
              {
                title: "1. Ignore Distracting Prepositional Phrases",
                keyPoint: 'Find the true head noun before "of" or "along with". Phrases like "as well as" do not make a singular subject plural.',
                workedExample: '"The Headmaster, together with his assistants, IS inspecting the hall." ("Headmaster" is singular).'
              },
              {
                title: "2. Proximity Rule for Either/Or & Neither/Nor",
                keyPoint: "The verb agrees with the subject closest to the verb.",
                workedExample: '"Either the prefects or the captain HAS the key." vs "Either the captain or the prefects HAVE the key."'
              }
            ],
            contentMarkdown: [
              'Subject-verb agreement is the most tested grammar rule in Ghanaian national examinations. Always strip away phrases set off by commas or beginning with "with", "together with", or "as well as" when choosing your verb.',
              'Indefinite pronouns such as "each", "everybody", "anyone", and "neither" always take singular verbs.'
            ]
          },
          {
            id: "eng-les-2",
            title: "1.2 Formal Letter Architecture & Essay Workshop (Assignment)",
            type: "assignment",
            durationMinutes: 40,
            summary: "Draft a structured formal letter applying proper salutation, heading, body paragraphs, and subscription.",
            assignmentPrompt: "Write a formal letter (180\u2013250 words) to the Director of Education in your district proposing two practical improvements to promote digital literacy and science learning in Junior High Schools.",
            contentMarkdown: [
              'Include your writer\u2019s address and date, the recipient\u2019s official title and address, a clear underlined or capitalized heading, three focused body paragraphs, and "Yours faithfully," followed by your signature and full name.'
            ]
          },
          {
            id: "eng-les-3",
            title: "1.3 Grammar & Usage Checkpoint Quiz",
            type: "quiz",
            durationMinutes: 12,
            summary: "Test your precision on concord, conditional clauses, and vocabulary in context.",
            contentMarkdown: ["Select the option that best completes each sentence."],
            quizQuestions: [
              {
                id: "eq-1",
                prompt: "Each of the shortlisted scholars _____ awarded a full tuition bursary.",
                options: ["were", "was", "have been", "are"],
                correctIndex: 1,
                explanation: '"Each" is singular, so it requires the singular verb "was".'
              },
              {
                id: "eq-2",
                prompt: "Neither Kwame nor his sisters _____ arrived for the morning briefing.",
                options: ["has", "is", "have", "was"],
                correctIndex: 2,
                explanation: 'With "neither...nor", the verb agrees with the nearer subject ("sisters", plural), so "have" is correct.'
              },
              {
                id: "eq-3",
                prompt: 'Which subscription is correct at the end of a formal letter beginning with "Dear Sir/Madam,"?',
                options: ["Yours sincerely,", "Yours affectionately,", "Yours faithfully,", "Your loving student,"],
                correctIndex: 2,
                explanation: 'Formal letters opened with "Dear Sir" or "Dear Madam" close with "Yours faithfully,".'
              }
            ]
          }
        ]
      }
    ]
  },
  {
    id: "computing-digital-literacy",
    title: "Computing, Algorithms & Digital Literacy",
    subtitle: "Foundational programming logic, spreadsheet formulas, hardware architecture, and safe online collaboration.",
    subject: "Computing",
    level: "Upper Primary",
    category: "elective",
    instructorName: "Samuel Adjei-Mensah",
    instructorCredential: "B.Sc. Computer Science \xB7 STEM & EdTech Coordinator",
    durationWeeks: 8,
    coverKey: "computing",
    outcomes: [
      "Design step-by-step flowcharts and pseudocode algorithms using loops and conditionals",
      "Use spreadsheet functions (SUM, AVERAGE, IF) to analyze student mark sheets",
      "Identify CPU, RAM, storage, and safe cybersecurity habits"
    ],
    createdAt: "2026-01-20T09:30:00.000Z",
    modules: [
      {
        id: "comp-mod-1",
        title: "Module 1: Computational Thinking & Spreadsheets",
        description: "Turn everyday tasks into clear algorithms and build real spreadsheet formulas.",
        lessons: [
          {
            id: "comp-les-1",
            title: "1.1 Decomposition, Flowcharts & Conditional Logic",
            type: "video_lesson",
            durationMinutes: 22,
            isFreePreview: true,
            summary: "Break problems down and represent decisions using standard flowchart symbols.",
            keyFormulas: [
              "Oval = Start / Stop",
              "Parallelogram = Input / Output",
              "Rectangle = Process",
              "Diamond = Decision (Yes / No)"
            ],
            slides: [
              {
                title: "1. What Makes a Good Algorithm?",
                keyPoint: "An algorithm must have unambiguous steps, clear inputs, a finite number of operations, and a defined output.",
                workedExample: 'To grade a quiz: Input score \u2192 Is score \u2265 50? \u2192 If Yes, Output "Pass"; Else, Output "Review".'
              }
            ],
            contentMarkdown: [
              "Before writing code in Python or Scratch, computer scientists map out logic with flowcharts. Diamonds represent branches where a condition evaluates to True or False.",
              "Decomposition means splitting a large challenge\u2014like building a school attendance tracker\u2014into smaller, testable parts."
            ]
          },
          {
            id: "comp-les-2",
            title: "1.2 Computing Fundamentals Quiz",
            type: "quiz",
            durationMinutes: 10,
            summary: "Verify flowchart symbols, memory types, and spreadsheet formula syntax.",
            contentMarkdown: ["Answer each question to earn credit for this lesson."],
            quizQuestions: [
              {
                id: "cq-1",
                prompt: "Which flowchart shape is used to represent a Yes/No decision step?",
                options: ["Rectangle", "Oval", "Diamond", "Circle"],
                correctIndex: 2,
                explanation: "A diamond symbol represents a branching decision or condition in a flowchart."
              },
              {
                id: "cq-2",
                prompt: "Which spreadsheet formula calculates the average of cells B2 through B6?",
                options: ["=SUM(B2:B6)", "=AVERAGE(B2:B6)", "=MEAN(B2-B6)", "=COUNT(B2:B6)"],
                correctIndex: 1,
                explanation: "=AVERAGE(B2:B6) returns the arithmetic mean of the cell range B2 to B6."
              },
              {
                id: "cq-3",
                prompt: "Which type of memory loses its contents when the computer is switched off?",
                options: ["SSD", "ROM", "RAM", "Hard Disk Drive"],
                correctIndex: 2,
                explanation: "RAM (Random Access Memory) is volatile primary memory and clears when power is turned off."
              }
            ]
          }
        ]
      }
    ]
  },
  {
    id: "wassce-elective-math",
    title: "WASSCE Elective Mathematics & Calculus",
    subtitle: "Rigorous Senior High School preparation covering Differentiation, Integration, Vectors, and Probability.",
    subject: "Elective Mathematics",
    level: "SHS / WASSCE",
    category: "elective",
    shsProgramme: "Science",
    instructorName: "Emmanuel K. Mensah",
    instructorCredential: "M.Ed. Mathematics Education \xB7 Senior WASSCE Examiner Prep",
    durationWeeks: 14,
    coverKey: "math",
    outcomes: [
      "Differentiate polynomials, products, quotients, and composite functions cleanly",
      "Find stationary points, gradients of tangents/normals, and rates of change",
      "Resolve 2D vectors, scalar products, and probability distributions under WASSCE conditions"
    ],
    createdAt: "2026-01-22T08:00:00.000Z",
    modules: [
      {
        id: "emath-mod-1",
        title: "Module 1: Differential Calculus & Applications",
        description: "Master first principles, power rule, chain rule, and optimization.",
        lessons: [
          {
            id: "emath-les-1",
            title: "1.1 Differentiation Rules & Stationary Points",
            type: "video_lesson",
            durationMinutes: 35,
            isFreePreview: true,
            summary: "Find dy/dx, locate turning points where dy/dx = 0, and classify maxima vs minima via d\xB2y/dx\xB2.",
            keyFormulas: [
              "d/dx (ax\u207F) = anx\u207F\u207B\xB9",
              "Stationary point: dy/dx = 0",
              "d\xB2y/dx\xB2 < 0 \u2192 Local Maximum; d\xB2y/dx\xB2 > 0 \u2192 Local Minimum"
            ],
            slides: [
              {
                title: "1. Tangent & Normal Gradients",
                keyPoint: "At x = a, gradient of tangent m\u2081 = dy/dx. Gradient of normal m\u2082 = \u22121 / m\u2081.",
                workedExample: "For y = x\xB3 \u2212 3x, dy/dx = 3x\xB2 \u2212 3. Setting 3x\xB2 \u2212 3 = 0 gives turning points at x = 1 and x = \u22121."
              }
            ],
            contentMarkdown: [
              "Calculus forms the backbone of WASSCE Elective Mathematics Paper 2. Always verify whether a question asks for the x-coordinate only or the full coordinates (x, y) of a stationary point.",
              "Use the second derivative test d\xB2y/dx\xB2 wherever polynomials are smooth\u2014it is faster and less error-prone than a sign table."
            ]
          },
          {
            id: "emath-les-2",
            title: "1.2 Calculus Mastery Quiz",
            type: "quiz",
            durationMinutes: 15,
            summary: "Assess derivatives, tangent gradients, and stationary point classification.",
            contentMarkdown: ["Work each derivative on paper before selecting your answer."],
            quizQuestions: [
              {
                id: "emq-1",
                prompt: "If y = 4x\xB3 \u2212 5x + 7, find dy/dx.",
                options: ["12x\xB2 \u2212 5", "12x\xB2 + 7", "4x\xB2 \u2212 5", "12x\xB3 \u2212 5"],
                correctIndex: 0,
                explanation: "Differentiating term by term gives 3\xB74x\xB2 \u2212 5 + 0 = 12x\xB2 \u2212 5."
              },
              {
                id: "emq-2",
                prompt: "Find the gradient of the curve y = 2x\xB2 \u2212 3x at the point where x = 2.",
                options: ["2", "5", "8", "11"],
                correctIndex: 1,
                explanation: "dy/dx = 4x \u2212 3. At x = 2, dy/dx = 4(2) \u2212 3 = 5."
              },
              {
                id: "emq-3",
                prompt: "At a stationary point, d\xB2y/dx\xB2 = \u22126. What is the nature of the turning point?",
                options: ["Local minimum", "Local maximum", "Point of inflection", "Vertical asymptote"],
                correctIndex: 1,
                explanation: "Because the second derivative is negative (\u22126 < 0), the curve is concave down, indicating a local maximum."
              }
            ]
          }
        ]
      }
    ]
  },
  {
    id: "upper-primary-foundations",
    title: "Upper Primary Quantitative & Verbal Mastery",
    subtitle: "Build rock-solid arithmetic fluency, reading comprehension, and logical reasoning for Basic 4\u20136 scholars.",
    subject: "Core Foundations",
    level: "Upper Primary",
    category: "core",
    instructorName: "Grace Osei-Tutu",
    instructorCredential: "M.A. Applied Linguistics \xB7 Primary & JHS Transition Lead",
    durationWeeks: 8,
    coverKey: "campus",
    outcomes: [
      "Master fractions, percentages, ratios, and multi-step word problems with confidence",
      "Read passages actively to summarize main ideas and infer vocabulary meanings",
      "Prepare smoothly for transition into Junior High School"
    ],
    createdAt: "2026-01-25T10:00:00.000Z",
    modules: [
      {
        id: "prim-mod-1",
        title: "Module 1: Ratios, Fractions & Active Reading",
        description: "Clear visual strategies for proportions and comprehension.",
        lessons: [
          {
            id: "prim-les-1",
            title: "1.1 Ratios, Sharing & Percentage Conversions",
            type: "video_lesson",
            durationMinutes: 20,
            isFreePreview: true,
            summary: "Divide quantities in given ratios and convert seamlessly between fractions, decimals, and percentages.",
            keyFormulas: [
              "Part = (Individual Ratio / Total Ratio Parts) \xD7 Total Quantity",
              "Percentage = (Part / Whole) \xD7 100%"
            ],
            contentMarkdown: [
              "When sharing an amount in a ratio such as 2 : 3, first add the ratio parts (2 + 3 = 5 parts) to find the value of one single part.",
              "Multiplying each person\u2019s share by the value of one part guarantees your final shares add back up to the total."
            ]
          },
          {
            id: "prim-les-2",
            title: "1.2 Primary Foundations Quiz",
            type: "quiz",
            durationMinutes: 10,
            summary: "Quick check on ratios, fractions, and percentages.",
            contentMarkdown: ["Try all three questions below!"],
            quizQuestions: [
              {
                id: "pq-1",
                prompt: "Share GHS 150 between Ama and Kofi in the ratio 2 : 3. How much does Kofi receive?",
                options: ["GHS 60", "GHS 75", "GHS 90", "GHS 100"],
                correctIndex: 2,
                explanation: "Total parts = 2 + 3 = 5. One part = 150 \xF7 5 = GHS 30. Kofi gets 3 \xD7 30 = GHS 90."
              },
              {
                id: "pq-2",
                prompt: "Convert 3/4 into a percentage.",
                options: ["34%", "65%", "75%", "80%"],
                correctIndex: 2,
                explanation: "(3 / 4) \xD7 100% = 75%."
              }
            ]
          }
        ]
      }
    ]
  },
  {
    id: "upper-primary-science-owop",
    title: "Upper Primary Integrated Science & OWOP",
    subtitle: "Core Basic 4\u20136 exploration of living systems, weather, matter, civic values, and our natural environment.",
    subject: "Integrated Science & OWOP",
    level: "Upper Primary",
    category: "core",
    instructorName: "Dr. Akosua Boateng",
    instructorCredential: "B.Sc. Biochemistry, PGDE \xB7 Primary & JHS Science Lead",
    durationWeeks: 8,
    coverKey: "science",
    outcomes: [
      "Describe states of matter, simple mixtures, and energy forms in daily life",
      "Explain parts of a flowering plant and personal/environmental hygiene practices",
      "Connect Ghanaian civic heritage and stewardship in Our World Our People"
    ],
    createdAt: "2026-01-26T09:00:00.000Z",
    modules: [
      {
        id: "upsci-mod-1",
        title: "Module 1: Matter, Plants & Our Environment",
        description: "Core scientific inquiry and environmental awareness for Upper Primary learners.",
        lessons: [
          {
            id: "upsci-les-1",
            title: "1.1 States of Matter & Reversible Changes",
            type: "video_lesson",
            durationMinutes: 20,
            isFreePreview: true,
            summary: "Compare solids, liquids, and gases and trace evaporation and condensation.",
            keyFormulas: ["Melting: Solid \u2192 Liquid", "Evaporation: Liquid \u2192 Gas"],
            contentMarkdown: [
              "Everything around us is made of matter, which exists primarily as solids, liquids, or gases depending on how tightly its particles are packed.",
              "Heating ice turns it into liquid water (melting), and further heating creates water vapour (evaporation)."
            ]
          },
          {
            id: "upsci-les-2",
            title: "1.2 Primary Science & OWOP Quiz",
            type: "quiz",
            durationMinutes: 10,
            summary: "Quick checkpoint on states of matter and plant nutrition.",
            contentMarkdown: ["Answer each question carefully."],
            quizQuestions: [
              {
                id: "upsq-1",
                prompt: "Which process changes liquid water into water vapour when heated?",
                options: ["Freezing", "Evaporation", "Condensation", "Melting"],
                correctIndex: 1,
                explanation: "Evaporation turns liquid water into vapour at the surface when heated."
              },
              {
                id: "upsq-2",
                prompt: "Which part of a plant absorbs water and mineral salts from the soil?",
                options: ["Petals", "Roots", "Stem", "Seeds"],
                correctIndex: 1,
                explanation: "Roots anchor the plant and absorb water and dissolved minerals from the soil."
              }
            ]
          }
        ]
      }
    ]
  },
  {
    id: "upper-primary-creative-french",
    title: "Upper Primary Creative Arts, French & R.M.E",
    subtitle: "Elective enrichment in visual composition, conversational French greetings, and moral values for Basic 4\u20136.",
    subject: "Creative Arts, French & R.M.E",
    level: "Upper Primary",
    category: "elective",
    instructorName: "Grace Osei-Tutu",
    instructorCredential: "M.A. Applied Linguistics \xB7 Primary & JHS Transition Lead",
    durationWeeks: 8,
    coverKey: "english",
    outcomes: [
      "Hold everyday French introductions and number conversations confidently",
      "Apply rhythm, colour harmony, and Ghanaian craft traditions in Creative Arts",
      "Reflect on integrity, obedience, and community responsibility in R.M.E"
    ],
    createdAt: "2026-01-27T09:00:00.000Z",
    modules: [
      {
        id: "upel-mod-1",
        title: "Module 1: French Foundations & Moral Values",
        description: "Practical elective skills for expressive Primary scholars.",
        lessons: [
          {
            id: "upel-les-1",
            title: "1.1 French Greetings, Numbers & Classroom Expressions",
            type: "video_lesson",
            durationMinutes: 20,
            isFreePreview: true,
            summary: "Greet elders and classmates in French and count from 1 to 30 accurately.",
            keyFormulas: ["Bonjour = Good morning / Hello", "Comment tu t\u2019appelles? = What is your name?"],
            contentMarkdown: [
              'French opens doors across West Africa. Begin every conversation politely with "Bonjour" in the morning and "Bonsoir" in the evening.',
              'To introduce yourself, say "Je m\u2019appelle..." followed by your name.'
            ]
          },
          {
            id: "upel-les-2",
            title: "1.2 Primary Electives Checkpoint Quiz",
            type: "quiz",
            durationMinutes: 10,
            summary: "Check your mastery of introductory French and R.M.E principles.",
            contentMarkdown: ["Select the best response for each prompt."],
            quizQuestions: [
              {
                id: "upeq-1",
                prompt: 'How do you say "Thank you very much" in French?',
                options: ["Bonjour", "Merci beaucoup", "Au revoir", "S\u2019il vous pla\xEEt"],
                correctIndex: 1,
                explanation: '"Merci beaucoup" means "Thank you very much".'
              },
              {
                id: "upeq-2",
                prompt: "Which quality promotes peaceful coexistence in both school and home communities?",
                options: ["Honesty and respect", "Boasting", "Selfishness", "Gossip"],
                correctIndex: 0,
                explanation: "Honesty and mutual respect build trust across families and classrooms."
              }
            ]
          }
        ]
      }
    ]
  },
  {
    id: "bece-social-studies",
    title: "BECE Social Studies & Citizenship",
    subtitle: "Core JHS 1\u20133 syllabus covering environment, governance, national development, and Section B essay framing.",
    subject: "Social Studies",
    level: "JHS / BECE",
    category: "core",
    instructorName: "Grace Osei-Tutu",
    instructorCredential: "M.A. Applied Linguistics \xB7 Humanities & Exam Strategy Lead",
    durationWeeks: 10,
    coverKey: "campus",
    outcomes: [
      "Analyze environmental conservation, citizenship rights, and constitutional governance",
      "Structure clear, high-scoring BECE Section B essays with real Ghanaian examples",
      "Connect economic production and entrepreneurship to national growth"
    ],
    createdAt: "2026-01-28T09:00:00.000Z",
    modules: [
      {
        id: "jsoc-mod-1",
        title: "Module 1: Environment, Governance & Citizenship",
        description: "Key core themes tested in BECE Social Studies Papers 1 and 2.",
        lessons: [
          {
            id: "jsoc-les-1",
            title: "1.1 Rights, Responsibilities & Democratic Governance",
            type: "video_lesson",
            durationMinutes: 25,
            isFreePreview: true,
            summary: "Distinguish fundamental human rights from civic duties under Ghana\u2019s 1992 Constitution.",
            keyFormulas: ["Arms of Government: Executive, Legislature, Judiciary"],
            contentMarkdown: [
              "Every right carries a matching civic responsibility\u2014paying taxes, protecting public property, and obeying lawful authority keep communities thriving.",
              "Separation of powers ensures the Executive, Legislature, and Judiciary check and balance one another."
            ]
          },
          {
            id: "jsoc-les-2",
            title: "1.2 Social Studies Checkpoint Quiz",
            type: "quiz",
            durationMinutes: 12,
            summary: "Test core civic governance and environmental management concepts.",
            contentMarkdown: ["Answer each question carefully."],
            quizQuestions: [
              {
                id: "jsq-1",
                prompt: "Which arm of government is primarily responsible for making laws in Ghana?",
                options: ["The Judiciary", "The Legislature (Parliament)", "The Electoral Commission", "The Civil Service"],
                correctIndex: 1,
                explanation: "Parliament (the Legislature) debates and passes bills into law."
              },
              {
                id: "jsq-2",
                prompt: "Which practice helps prevent soil erosion on sloping farmland?",
                options: ["Bush burning", "Contour ploughing and terracing", "Overgrazing", "Deforestation"],
                correctIndex: 1,
                explanation: "Contour ploughing slows surface runoff and conserves topsoil."
              }
            ]
          }
        ]
      }
    ]
  },
  {
    id: "bece-computing-ict",
    title: "BECE Computing, ICT & Digital Citizenship",
    subtitle: "JHS Elective & Practical preparation covering hardware, spreadsheets, binary logic, and web productivity.",
    subject: "Computing & ICT",
    level: "JHS / BECE",
    category: "elective",
    instructorName: "Samuel Adjei-Mensah",
    instructorCredential: "B.Sc. Computer Science \xB7 STEM & EdTech Coordinator",
    durationWeeks: 10,
    coverKey: "computing",
    outcomes: [
      "Convert between binary and denary numbers and trace logic gates cleanly",
      "Apply Excel formulas (=SUM, =AVERAGE, =IF) to BECE practical scenario questions",
      "Demonstrate safe digital citizenship, file management, and network topologies"
    ],
    createdAt: "2026-01-29T09:00:00.000Z",
    modules: [
      {
        id: "jict-mod-1",
        title: "Module 1: Binary Systems, Spreadsheets & Networks",
        description: "Practical ICT skills aligned to the NaCCA JHS Computing syllabus.",
        lessons: [
          {
            id: "jict-les-1",
            title: "1.1 Binary Number Conversions & Spreadsheet Logic",
            type: "video_lesson",
            durationMinutes: 25,
            isFreePreview: true,
            summary: "Convert base-10 numbers to binary and write conditional =IF spreadsheet formulas.",
            keyFormulas: ['=IF(B2>=50, "Pass", "Review")', "Binary place values: 128, 64, 32, 16, 8, 4, 2, 1"],
            contentMarkdown: [
              "Computers store all instructions and numbers in binary (0s and 1s). To convert 13 into binary, break it into powers of two: 8 + 4 + 1 = 1101\u2082.",
              "Spreadsheet functions always start with an equals sign (=) and reference cell ranges cleanly using colons."
            ]
          },
          {
            id: "jict-les-2",
            title: "1.2 JHS Computing Quiz",
            type: "quiz",
            durationMinutes: 12,
            summary: "Verify binary conversion and spreadsheet formula syntax.",
            contentMarkdown: ["Choose the best answer for each question."],
            quizQuestions: [
              {
                id: "jicq-1",
                prompt: "What is the binary equivalent of the decimal number 10?",
                options: ["1001\u2082", "1010\u2082", "1100\u2082", "1011\u2082"],
                correctIndex: 1,
                explanation: "10 = 8 + 2 = (1\xD78) + (0\xD74) + (1\xD72) + (0\xD71) = 1010\u2082."
              },
              {
                id: "jicq-2",
                prompt: "Which symbol must precede every formula in Microsoft Excel or Google Sheets?",
                options: ["#", "@", "=", "$"],
                correctIndex: 2,
                explanation: "Every spreadsheet formula begins with the equals sign (=)."
              }
            ]
          }
        ]
      }
    ]
  },
  {
    id: "bece-career-tech-rme",
    title: "BECE Career Tech, R.M.E & French Electives",
    subtitle: "Structured BECE electives covering Career Technology, Religious & Moral Education, and French.",
    subject: "Career Tech, R.M.E & French",
    level: "JHS / BECE",
    category: "elective",
    instructorName: "Grace Osei-Tutu",
    instructorCredential: "M.A. Applied Linguistics \xB7 BECE Electives Coordinator",
    durationWeeks: 10,
    coverKey: "english",
    outcomes: [
      "Identify workshop safety rules, materials, and technical sketching principles in Career Technology",
      "Compare major religious moral teachings, rites of passage, and ethical decision-making in R.M.E",
      "Write concise BECE French comprehension and guided composition responses"
    ],
    createdAt: "2026-01-30T09:00:00.000Z",
    modules: [
      {
        id: "jct-mod-1",
        title: "Module 1: Career Tech Design, R.M.E & French",
        description: "High-yield elective preparation for BECE candidates.",
        lessons: [
          {
            id: "jct-les-1",
            title: "1.1 Rites of Passage, Workshop Safety & French Verbs",
            type: "video_lesson",
            durationMinutes: 24,
            isFreePreview: true,
            summary: "Master key definitions across R.M.E ethics, Career Tech tools, and present-tense French verbs.",
            keyFormulas: ["\xEAtre (to be): je suis, tu es, il/elle est", "Orthographic projection: Front, Plan, End view"],
            contentMarkdown: [
              "In R.M.E Section B, always support moral principles with clear practical benefits to family and national harmony.",
              "In Career Technology, workshop safety begins with wearing protective goggles, keeping tools organized, and selecting the right measuring tool for wood, metal, or fabric."
            ]
          },
          {
            id: "jct-les-2",
            title: "1.2 JHS Electives Checkpoint Quiz",
            type: "quiz",
            durationMinutes: 12,
            summary: "Assess R.M.E, Career Technology, and French grammar essentials.",
            contentMarkdown: ["Select the correct answer for each item."],
            quizQuestions: [
              {
                id: "jctq-1",
                prompt: "Which instrument is best for checking whether a wooden corner is a true 90\xB0 right angle?",
                options: ["Try square", "Chisel", "Mallet", "G-clamp"],
                correctIndex: 0,
                explanation: "A try square tests 90\xB0 squareness on timber and sheet materials."
              },
              {
                id: "jctq-2",
                prompt: 'Complete the French sentence: "Nous _____ \xE9l\xE8ves \xE0 B.H.G."',
                options: ["suis", "es", "sommes", "sont"],
                correctIndex: 2,
                explanation: 'The first-person plural conjugation of \xEAtre with "Nous" is "sommes".'
              }
            ]
          }
        ]
      }
    ]
  },
  {
    id: "wassce-core-math-english",
    title: "WASSCE Core Mathematics & English Language",
    subtitle: "Essential WAEC Core preparation across Trigonometry, Statistics, Logarithms, Concord, and Essay Comprehension.",
    subject: "Core Mathematics & English",
    level: "SHS / WASSCE",
    category: "core",
    instructorName: "Emmanuel K. Mensah",
    instructorCredential: "M.Ed. Mathematics Education \xB7 Senior WASSCE Examiner Prep",
    durationWeeks: 14,
    coverKey: "math",
    outcomes: [
      "Solve WASSCE Core Math questions on surds, circle theorems, trigonometry, and cumulative frequency",
      "Write distinction-grade argumentative essays, speeches, and concise summary answers",
      "Eliminate common Paper 1 objective and Paper 2 theory traps under strict timing"
    ],
    createdAt: "2026-01-31T09:00:00.000Z",
    modules: [
      {
        id: "wcore1-mod-1",
        title: "Module 1: Surds, Circle Theorems & Summary Writing",
        description: "High-impact WAEC Core Mathematics and English Language mastery.",
        lessons: [
          {
            id: "wcore1-les-1",
            title: "1.1 Circle Theorems & Surds Simplification",
            type: "video_lesson",
            durationMinutes: 32,
            isFreePreview: true,
            summary: "Apply angle at the centre = 2\xD7 angle at circumference and rationalize surd denominators.",
            keyFormulas: [
              "Opposite angles of a cyclic quadrilateral sum to 180\xB0",
              "a / (\u221Ab + \u221Ac) \u2192 multiply top & bottom by conjugate (\u221Ab \u2212 \u221Ac)"
            ],
            contentMarkdown: [
              "Circle theorems appear almost every year in WASSCE Core Mathematics Paper 2. Always label the centre O, radii (creating isosceles triangles), and cyclic quadrilaterals first.",
              "For English Language summary writing, lift no full sentences verbatim\u2014state each core idea in one direct, grammatical sentence."
            ]
          },
          {
            id: "wcore1-les-2",
            title: "1.2 WASSCE Core Math & English Quiz",
            type: "quiz",
            durationMinutes: 15,
            summary: "Check surd rationalization, circle theorems, and English summary rules.",
            contentMarkdown: ["Work through each problem carefully."],
            quizQuestions: [
              {
                id: "wc1q-1",
                prompt: "In a cyclic quadrilateral ABCD, \u2220A = 74\xB0. What is the measure of the opposite angle \u2220C?",
                options: ["74\xB0", "90\xB0", "106\xB0", "148\xB0"],
                correctIndex: 2,
                explanation: "Opposite angles of a cyclic quadrilateral are supplementary: 180\xB0 \u2212 74\xB0 = 106\xB0."
              },
              {
                id: "wc1q-2",
                prompt: "Simplify \u221A48 into its simplest surd form.",
                options: ["2\u221A12", "4\u221A3", "3\u221A4", "6\u221A2"],
                correctIndex: 1,
                explanation: "\u221A48 = \u221A(16 \xD7 3) = 4\u221A3."
              }
            ]
          }
        ]
      }
    ]
  },
  {
    id: "wassce-core-science-social",
    title: "WASSCE Core General Science & Social Studies",
    subtitle: "Compulsory SHS Core mastery covering Genetics, Stoichiometry, Mechanics, National Economy, and Governance.",
    subject: "General Science & Social Studies",
    level: "SHS / WASSCE",
    category: "core",
    instructorName: "Dr. Akosua Boateng",
    instructorCredential: "B.Sc. Biochemistry, PGDE \xB7 Senior WAEC Science Lead",
    durationWeeks: 14,
    coverKey: "science",
    outcomes: [
      "Calculate mole ratios, molarity, power, and Mendelian genetic crosses for WASSCE Paper 2 & 3",
      "Analyze Ghana\u2019s socioeconomic development, rule of law, and sustainable resource policy",
      "Excel in WAEC General Science Test of Practical Work (Paper 3)"
    ],
    createdAt: "2026-02-01T09:00:00.000Z",
    modules: [
      {
        id: "wcore2-mod-1",
        title: "Module 1: Mole Concept, Kinematics & National Development",
        description: "Unified WAEC Core General Science & Social Studies examination readiness.",
        lessons: [
          {
            id: "wcore2-les-1",
            title: "1.1 The Mole Concept, Energy & Sustainable Development",
            type: "video_lesson",
            durationMinutes: 30,
            isFreePreview: true,
            summary: "Relate moles n = m/M, mechanical kinetic energy KE = \xBDmv\xB2, and Social Studies economic indicators.",
            keyFormulas: ["n = mass / molar mass", "KE = \xBDmv\xB2", "PE = mgh"],
            contentMarkdown: [
              "In WASSCE General Science, stoichiometry connects mass, molar mass, and balanced chemical equations using simple whole-number mole ratios.",
              "In Social Studies, distinguish between economic growth (GDP increase) and holistic national development (education, healthcare, infrastructure, and civic equity)."
            ]
          },
          {
            id: "wcore2-les-2",
            title: "1.2 Core Science & Social Quiz",
            type: "quiz",
            durationMinutes: 15,
            summary: "Assess core mole calculations, mechanics, and governance.",
            contentMarkdown: ["Answer each question carefully."],
            quizQuestions: [
              {
                id: "wc2q-1",
                prompt: "Calculate the number of moles in 36 g of water (H\u2082O, molar mass = 18 g/mol).",
                options: ["0.5 mol", "1.0 mol", "2.0 mol", "4.0 mol"],
                correctIndex: 2,
                explanation: "n = m / M = 36 / 18 = 2.0 moles."
              },
              {
                id: "wc2q-2",
                prompt: "Which concept describes meeting present societal needs without compromising future generations?",
                options: ["Urbanization", "Sustainable development", "Inflation", "Monoculture"],
                correctIndex: 1,
                explanation: "Sustainable development balances economic progress with long-term environmental stewardship."
              }
            ]
          }
        ]
      }
    ]
  },
  {
    id: "wassce-science-electives",
    title: "WASSCE Science Electives: Physics, Chemistry & Biology",
    subtitle: "Dedicated SHS Science track covering Kinematics, Electromagnetism, Organic Chemistry, and Molecular Genetics.",
    subject: "Physics, Chemistry & Biology",
    level: "SHS / WASSCE",
    category: "elective",
    shsProgramme: "Science",
    instructorName: "Dr. Akosua Boateng",
    instructorCredential: "B.Sc. Biochemistry, PGDE \xB7 Senior WAEC Science Lead",
    durationWeeks: 14,
    coverKey: "science",
    outcomes: [
      "Resolve projectile motion, circuits, and wave optics problems in Elective Physics",
      "Balance redox equations, titration calculations, and IUPAC organic nomenclature in Chemistry",
      "Explain DNA replication, enzyme kinetics, and ecological pyramids in Elective Biology"
    ],
    createdAt: "2026-02-02T09:00:00.000Z",
    modules: [
      {
        id: "wsci-mod-1",
        title: "Module 1: Mechanics, Titration & Cellular Genetics",
        description: "High-yield elective preparation for SHS Science students.",
        lessons: [
          {
            id: "wsci-les-1",
            title: "1.1 Equations of Motion, Volumetric Analysis & Enzymes",
            type: "video_lesson",
            durationMinutes: 36,
            isFreePreview: true,
            summary: "Master SUVAT kinematics, C\u2081V\u2081/n\u2081 = C\u2082V\u2082/n\u2082 titrations, and enzyme-substrate specificity.",
            keyFormulas: ["v\xB2 = u\xB2 + 2as", "(C\u2090V\u2090) / (C_bV_b) = n\u2090 / n_b"],
            contentMarkdown: [
              "SHS Science students must bridge mathematical fluency with rigorous laboratory interpretation across Physics, Chemistry, and Biology.",
              "In volumetric analysis, always write the balanced neutralization equation first to identify the exact mole ratio n\u2090 : n_b before plugging values into the titration formula."
            ]
          },
          {
            id: "wsci-les-2",
            title: "1.2 SHS Science Electives Quiz",
            type: "quiz",
            durationMinutes: 15,
            summary: "Assess kinematics, chemistry molarity, and biological enzymes.",
            contentMarkdown: ["Select the correct option for each question."],
            quizQuestions: [
              {
                id: "wsq-1",
                prompt: "A car starts from rest and accelerates uniformly at 3 m/s\xB2 for 4 s. Find its final velocity.",
                options: ["7 m/s", "12 m/s", "24 m/s", "48 m/s"],
                correctIndex: 1,
                explanation: "v = u + at = 0 + 3(4) = 12 m/s."
              },
              {
                id: "wsq-2",
                prompt: "Which functional group characterizes alkanoic (carboxylic) acids?",
                options: ["\u2212OH", "\u2212CHO", "\u2212COOH", "\u2212NH\u2082"],
                correctIndex: 2,
                explanation: "Carboxylic acids contain the carboxyl functional group \u2212COOH."
              }
            ]
          }
        ]
      }
    ]
  },
  {
    id: "wassce-business-electives",
    title: "WASSCE Business Electives: Accounting, Management & Economics",
    subtitle: "Comprehensive SHS Business track covering Financial Accounting, Business Management, Costing, and Economics.",
    subject: "Financial Accounting, Business Mgmt & Economics",
    level: "SHS / WASSCE",
    category: "elective",
    shsProgramme: "Business",
    instructorName: "Emmanuel K. Mensah",
    instructorCredential: "M.Ed. Mathematics & Business Quantitative Lead \xB7 WASSCE Examiner Prep",
    durationWeeks: 14,
    coverKey: "campus",
    outcomes: [
      "Prepare Trading, Profit & Loss accounts and Statements of Financial Position with adjustments",
      "Analyze demand-supply elasticity, national income, and monetary policy in Economics",
      "Apply organizational leadership, marketing mix, and break-even costing in Business Management"
    ],
    createdAt: "2026-02-03T09:00:00.000Z",
    modules: [
      {
        id: "wbus-mod-1",
        title: "Module 1: Final Accounts, Costing & Market Equilibrium",
        description: "Core quantitative and essay mastery for SHS Business scholars.",
        lessons: [
          {
            id: "wbus-les-1",
            title: "1.1 Accounting Equation, Accruals & Price Elasticity",
            type: "video_lesson",
            durationMinutes: 35,
            isFreePreview: true,
            summary: "Balance Assets = Capital + Liabilities and compute Price Elasticity of Demand (PED).",
            keyFormulas: [
              "Assets = Equity (Capital) + Liabilities",
              "Gross Profit = Net Sales \u2212 Cost of Goods Sold",
              "PED = (% Change in Quantity Demanded) / (% Change in Price)"
            ],
            contentMarkdown: [
              "Every double-entry adjustment affects both the Income Statement and the Statement of Financial Position. Remember: accrued expenses are added to expenses and shown under current liabilities.",
              "In Business Economics, goods with |PED| > 1 are price elastic\u2014meaning a modest price reduction increases total revenue."
            ]
          },
          {
            id: "wbus-les-2",
            title: "1.2 SHS Business Electives Quiz",
            type: "quiz",
            durationMinutes: 15,
            summary: "Test accounting adjustments, gross profit, and elasticity.",
            contentMarkdown: ["Answer all questions below."],
            quizQuestions: [
              {
                id: "wbq-1",
                prompt: "If Net Sales = GHS 45,000 and Cost of Goods Sold = GHS 29,000, what is Gross Profit?",
                options: ["GHS 16,000", "GHS 74,000", "GHS 14,000", "GHS 29,000"],
                correctIndex: 0,
                explanation: "Gross Profit = Net Sales \u2212 Cost of Goods Sold = 45,000 \u2212 29,000 = GHS 16,000."
              },
              {
                id: "wbq-2",
                prompt: "Which management function involves setting goals and deciding actions ahead of time?",
                options: ["Controlling", "Planning", "Staffing", "Delegation"],
                correctIndex: 1,
                explanation: "Planning establishes objectives and determines the strategy to achieve them."
              }
            ]
          }
        ]
      }
    ]
  },
  {
    id: "wassce-general-arts-electives",
    title: "WASSCE General Arts: Economics, Literature, Geography & Government",
    subtitle: "Targeted SHS General Arts elective preparation spanning Economic Theory, Literary Analysis, Map Reading, and Politics.",
    subject: "Economics, Literature, Geography & Government",
    level: "SHS / WASSCE",
    category: "elective",
    shsProgramme: "General Arts",
    instructorName: "Grace Osei-Tutu",
    instructorCredential: "M.A. Applied Linguistics \xB7 General Arts & Humanities Chair",
    durationWeeks: 14,
    coverKey: "english",
    outcomes: [
      "Evaluate literary devices, characterization, and unseen poetry in Literature-in-English",
      "Interpret topographic contour maps, drainage patterns, and climate graphs in Geography",
      "Construct analytical WASSCE essays in Economics, Government, History, and French"
    ],
    createdAt: "2026-02-04T09:00:00.000Z",
    modules: [
      {
        id: "wgart-mod-1",
        title: "Module 1: Literary Criticism, Constitutionalism & Cartography",
        description: "Interdisciplinary distinction prep for General Arts students.",
        lessons: [
          {
            id: "wgart-les-1",
            title: "1.1 Poetic Devices, Separation of Powers & Contour Maps",
            type: "video_lesson",
            durationMinutes: 32,
            isFreePreview: true,
            summary: "Analyze metaphor, irony, and tone alongside topographic relief and constitutional checks.",
            keyFormulas: [
              "Gradient = Vertical Interval (VI) / Horizontal Equivalent (HE)",
              "Close contour lines = Steep slope; Wide contour lines = Gentle slope"
            ],
            contentMarkdown: [
              "In WASSCE Literature-in-English, never merely name a figure of speech\u2014explain how the metaphor or irony shapes the poem\u2019s mood and theme.",
              "In Geography Paper 2 map work, convert both Vertical Interval and Horizontal Equivalent into identical units (metres) before expressing the gradient as 1 : N."
            ]
          },
          {
            id: "wgart-les-2",
            title: "1.2 SHS General Arts Electives Quiz",
            type: "quiz",
            durationMinutes: 15,
            summary: "Verify literary analysis, geography gradients, and government concepts.",
            contentMarkdown: ["Select the strongest option for each item."],
            quizQuestions: [
              {
                id: "wgaq-1",
                prompt: "On a topographic map, tightly spaced contour lines indicate:",
                options: ["A gentle valley floor", "A steep slope or escarpment", "A flat plateau", "Permanent swamp"],
                correctIndex: 1,
                explanation: "Closely packed contours show elevation changing rapidly over a short horizontal distance\u2014a steep slope."
              },
              {
                id: "wgaq-2",
                prompt: "Which system concentrates sovereign constitutional power in a single central national legislature?",
                options: ["Federal system", "Confederal system", "Unitary system", "Collegiate monarchy"],
                correctIndex: 2,
                explanation: "A unitary state vests supreme legislative authority in the central government."
              }
            ]
          }
        ]
      }
    ]
  }
];
var SEED_LIVE_SESSIONS = [
  {
    id: "live-bece-math-clinic",
    title: "BECE Mathematics Intensive: Venn Diagrams & Plane Geometry",
    subject: "Mathematics",
    level: "JHS / BECE",
    instructorName: "Emmanuel K. Mensah",
    scheduledDate: "Today",
    scheduledTime: "16:30 GMT",
    durationMinutes: 60,
    status: "live",
    description: "Live interactive whiteboard problem-solving session walking through Section B past questions step by step.",
    agenda: [
      "Two-set & three-set Venn diagram word problems",
      "Polygon exterior & interior angle shortcuts",
      "Live student Q&A on the interactive board"
    ]
  },
  {
    id: "live-science-cells",
    title: "Integrated Science Lab: Photosynthesis, Osmosis & Acid-Base Titrations",
    subject: "Integrated Science",
    level: "JHS / BECE",
    instructorName: "Dr. Akosua Boateng",
    scheduledDate: "Tomorrow",
    scheduledTime: "17:00 GMT",
    durationMinutes: 55,
    status: "scheduled",
    description: "Guided virtual experiment breakdown with diagram labeling and BECE practical specimen tips.",
    agenda: [
      "Testing a leaf for starch \u2014 safety & procedure",
      "Comparing xylem & phloem vascular transport",
      "Neutralization equations & litmus indicators"
    ]
  },
  {
    id: "live-wassce-calculus",
    title: "WASSCE Elective Math: Optimization & Curve Sketching",
    subject: "Elective Mathematics",
    level: "SHS / WASSCE",
    instructorName: "Emmanuel K. Mensah",
    scheduledDate: "Friday",
    scheduledTime: "18:00 GMT",
    durationMinutes: 65,
    status: "scheduled",
    description: "Turning points, tangents, normals, and maximum-area word problems solved live on canvas.",
    agenda: [
      "First & second derivative tests",
      "Equations of tangents and normals",
      "Past WASSCE Paper 2 worked solution"
    ]
  },
  {
    id: "replay-english-formal",
    title: "English Composition Workshop: Formal Letters & Concord Mastery",
    subject: "English Language",
    level: "JHS / BECE",
    instructorName: "Grace Osei-Tutu",
    scheduledDate: "Recorded Replay",
    scheduledTime: "52 mins",
    durationMinutes: 52,
    status: "recorded",
    description: "Full recorded masterclass covering formal letter layout, tone, and common concord pitfalls.",
    agenda: [
      "Heading, salutation, and paragraph transitions",
      "Eliminating subject-verb agreement mistakes",
      "Examiner rubric checklist for 30/30 essays"
    ],
    replaySummary: 'Key takeaway: Keep formal letters focused on 3 concise body paragraphs, avoid contractions like "don\u2019t" or "can\u2019t", and double-check that singular subjects paired with "together with" still take singular verbs.'
  }
];
var SEED_LIVE_MESSAGES = [
  {
    id: "msg-1",
    sessionId: "live-bece-math-clinic",
    userId: "tutor-seed",
    userName: "Emmanuel K. Mensah",
    userRole: "instructor",
    kind: "message",
    text: "Welcome to today\u2019s BECE Mathematics Intensive. Use the whiteboard canvas to follow along or raise your hand in chat with any question.",
    createdAt: "2026-11-30T09:50:00.000Z"
  },
  {
    id: "msg-2",
    sessionId: "live-bece-math-clinic",
    userId: "student-seed",
    userName: "Abena Mensah",
    userRole: "student",
    kind: "question",
    text: 'Sir, when a question says "at least one subject", does that include students offering both?',
    createdAt: "2026-11-30T09:54:00.000Z"
  },
  {
    id: "msg-3",
    sessionId: "live-bece-math-clinic",
    userId: "tutor-seed",
    userName: "Emmanuel K. Mensah",
    userRole: "instructor",
    kind: "message",
    text: 'Yes! "At least one" means the union n(A \u222A B), which includes Only A, Both, and Only B \u2014 everything inside the two circles.',
    createdAt: "2026-11-30T09:55:00.000Z"
  }
];
var SEED_EXAM_DATES = [
  {
    id: "exam-bece-2027",
    title: "2027 BECE National Examination",
    track: "JHS / BECE",
    examDate: "2027-06-09T09:00:00.000Z",
    notes: "Core Mathematics, English Language & Integrated Science sitting window.",
    createdAt: "2026-11-30T08:00:00.000Z",
    updatedAt: "2026-11-30T08:00:00.000Z"
  },
  {
    id: "exam-wassce-2027",
    title: "2027 WASSCE School & Private Candidates",
    track: "SHS / WASSCE",
    examDate: "2027-05-12T08:30:00.000Z",
    notes: "Elective Mathematics & Core Subject written papers commence.",
    createdAt: "2026-11-30T08:00:00.000Z",
    updatedAt: "2026-11-30T08:00:00.000Z"
  },
  {
    id: "exam-primary-diagnostic-2027",
    title: "Upper Primary Term 2 Diagnostic Assessment",
    track: "Upper Primary",
    examDate: "2027-03-20T09:00:00.000Z",
    notes: "B.H.G Quantitative, Verbal & Computing checkpoint assessment.",
    createdAt: "2026-11-30T08:00:00.000Z",
    updatedAt: "2026-11-30T08:00:00.000Z"
  }
];
var SEED_ROUTINE_SLOTS = [
  // Upper Primary Routine (LMS + Live)
  {
    id: "rtn-up-mon",
    day: "Monday",
    timeSlot: "15:30 \u2013 16:30 GMT",
    track: "Upper Primary",
    subject: "Mathematics",
    activityType: "LMS Lesson & Slides",
    title: "Fractions, Decimals & Word Problems (LMS Interactive Slides)",
    lmsPath: "/courses",
    instructorName: "Emmanuel K. Mensah"
  },
  {
    id: "rtn-up-tue",
    day: "Tuesday",
    timeSlot: "16:00 \u2013 17:00 GMT",
    track: "Upper Primary",
    subject: "English Language",
    activityType: "Live Whiteboard Class",
    title: "Reading Comprehension & Sentence Structure Live Clinic",
    lmsPath: "/classroom",
    instructorName: "Grace Osei-Tutu"
  },
  {
    id: "rtn-up-wed",
    day: "Wednesday",
    timeSlot: "15:30 \u2013 16:30 GMT",
    track: "Upper Primary",
    subject: "Integrated Science",
    activityType: "LMS Graded Quiz",
    title: "Matter, Energy & Living Things Checkpoint Quiz in LMS",
    lmsPath: "/courses",
    instructorName: "Dr. Akosua Boateng"
  },
  {
    id: "rtn-up-thu",
    day: "Thursday",
    timeSlot: "16:00 \u2013 17:00 GMT",
    track: "Upper Primary",
    subject: "Computing & ICT",
    activityType: "LMS Lesson & Slides",
    title: "Digital Literacy & Safe Computing Practice Module",
    lmsPath: "/courses",
    instructorName: "Kwame Boateng"
  },
  {
    id: "rtn-up-fri",
    day: "Friday",
    timeSlot: "15:30 \u2013 16:30 GMT",
    track: "Upper Primary",
    subject: "Core Foundations",
    activityType: "LMS Assignment",
    title: "Weekly Written Problem Set Submission & Tutor Marking",
    lmsPath: "/portal",
    instructorName: "B.H.G Primary Faculty"
  },
  {
    id: "rtn-up-sat",
    day: "Saturday",
    timeSlot: "09:30 \u2013 11:00 GMT",
    track: "Upper Primary",
    subject: "All Track Subjects",
    activityType: "LMS Past Paper Clinic",
    title: "Weekend LMS Revision Notes & Diagnostic Review",
    lmsPath: "/portal",
    instructorName: "B.H.G Primary Faculty"
  },
  // JHS / BECE Routine (LMS + Live)
  {
    id: "rtn-jhs-mon",
    day: "Monday",
    timeSlot: "16:30 \u2013 17:45 GMT",
    track: "JHS / BECE",
    subject: "Core Mathematics",
    activityType: "LMS Lesson & Slides",
    title: "Algebraic Expressions, Sets & Linear Equations (LMS Deck)",
    lmsPath: "/courses",
    instructorName: "Emmanuel K. Mensah"
  },
  {
    id: "rtn-jhs-tue",
    day: "Tuesday",
    timeSlot: "16:30 \u2013 17:45 GMT",
    track: "JHS / BECE",
    subject: "Integrated Science",
    activityType: "Live Whiteboard Class",
    title: "BECE Science Diagrams, Acid-Base Reactions & Live Q&A",
    lmsPath: "/classroom",
    instructorName: "Dr. Akosua Boateng"
  },
  {
    id: "rtn-jhs-wed",
    day: "Wednesday",
    timeSlot: "17:00 \u2013 18:00 GMT",
    track: "JHS / BECE",
    subject: "English Language",
    activityType: "LMS Graded Quiz",
    title: "Concord, Lexis & Structure Timed LMS Objective Quiz",
    lmsPath: "/courses",
    instructorName: "Grace Osei-Tutu"
  },
  {
    id: "rtn-jhs-thu",
    day: "Thursday",
    timeSlot: "16:30 \u2013 17:45 GMT",
    track: "JHS / BECE",
    subject: "Social Studies & Electives",
    activityType: "LMS Lesson & Slides",
    title: "Civic Responsibility, Computing & Career Tech LMS Modules",
    lmsPath: "/courses",
    instructorName: "B.H.G JHS Faculty"
  },
  {
    id: "rtn-jhs-fri",
    day: "Friday",
    timeSlot: "17:00 \u2013 18:15 GMT",
    track: "JHS / BECE",
    subject: "Mathematics & Science",
    activityType: "LMS Assignment",
    title: "BECE Section B Essay & Calculation Submission in LMS",
    lmsPath: "/portal",
    instructorName: "Emmanuel K. Mensah"
  },
  {
    id: "rtn-jhs-sat",
    day: "Saturday",
    timeSlot: "10:00 \u2013 12:00 GMT",
    track: "JHS / BECE",
    subject: "BECE Past Questions",
    activityType: "LMS Past Paper Clinic",
    title: "Live Whiteboard Past Paper Walkthrough & LMS Replay Archive",
    lmsPath: "/classroom",
    instructorName: "B.H.G BECE Examiners"
  },
  // SHS / WASSCE Routine (LMS + Live)
  {
    id: "rtn-shs-mon",
    day: "Monday",
    timeSlot: "18:00 \u2013 19:15 GMT",
    track: "SHS / WASSCE",
    subject: "Core & Elective Mathematics",
    activityType: "LMS Lesson & Slides",
    title: "Functions, Trigonometry & Calculus Interactive LMS Slides",
    lmsPath: "/courses",
    instructorName: "Emmanuel K. Mensah"
  },
  {
    id: "rtn-shs-tue",
    day: "Tuesday",
    timeSlot: "18:00 \u2013 19:15 GMT",
    track: "SHS / WASSCE",
    subject: "Science / Business / Arts Electives",
    activityType: "LMS Graded Quiz",
    title: "Track Elective Timed Multiple-Choice Mastery Test in LMS",
    lmsPath: "/courses",
    instructorName: "B.H.G SHS Faculty"
  },
  {
    id: "rtn-shs-wed",
    day: "Wednesday",
    timeSlot: "18:00 \u2013 19:15 GMT",
    track: "SHS / WASSCE",
    subject: "English Language & Social Studies",
    activityType: "Live Whiteboard Class",
    title: "WASSCE Summary Writing, Essay Structure & Oral English Live",
    lmsPath: "/classroom",
    instructorName: "Grace Osei-Tutu"
  },
  {
    id: "rtn-shs-thu",
    day: "Thursday",
    timeSlot: "18:00 \u2013 19:15 GMT",
    track: "SHS / WASSCE",
    subject: "General Science & Programme Electives",
    activityType: "LMS Lesson & Slides",
    title: "Physics, Chemistry, Accounting & Government LMS Study Units",
    lmsPath: "/courses",
    instructorName: "B.H.G SHS Faculty"
  },
  {
    id: "rtn-shs-fri",
    day: "Friday",
    timeSlot: "18:00 \u2013 19:30 GMT",
    track: "SHS / WASSCE",
    subject: "WASSCE Paper 2",
    activityType: "LMS Assignment",
    title: "Structured Theory & Practical Assignment Marking in LMS",
    lmsPath: "/portal",
    instructorName: "B.H.G WASSCE Tutors"
  },
  {
    id: "rtn-shs-sat",
    day: "Saturday",
    timeSlot: "13:00 \u2013 15:00 GMT",
    track: "SHS / WASSCE",
    subject: "WASSCE Examination Clinic",
    activityType: "LMS Past Paper Clinic",
    title: "Chief Examiner Past Paper Clinic + Recorded LMS Replay",
    lmsPath: "/classroom",
    instructorName: "B.H.G WASSCE Faculty"
  }
];

// src/server/storage.ts
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
function getRemoteKvConfig() {
  const url = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || process.env.BHG_KV_REST_URL || "").trim().replace(/\/+$/, "");
  const token = (process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || process.env.BHG_KV_REST_TOKEN || "").trim();
  if (url && token && /^https?:\/\//i.test(url)) {
    return {
      configured: true,
      url,
      token,
      provider: "upstash_kv"
    };
  }
  return {
    configured: false,
    url: "",
    token: "",
    provider: "none"
  };
}
async function runRemoteKvCommand(command, timeoutMs = 8e3) {
  const cfg = getRemoteKvConfig();
  if (!cfg.configured) {
    return { ok: false, error: "Remote KV is not configured." };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(cfg.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(command),
      signal: controller.signal
    });
    const text = await res.text();
    let parsed = {};
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      return { ok: false, error: `Invalid remote KV JSON response (${res.status}).` };
    }
    if (!res.ok || parsed.error) {
      return { ok: false, error: parsed.error || `Remote KV request failed (${res.status}).` };
    }
    return { ok: true, result: parsed.result };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Remote KV network error." };
  } finally {
    clearTimeout(timer);
  }
}
async function savePersistedBlob(namespace, storageFileName, buffer) {
  const cfg = getRemoteKvConfig();
  if (!cfg.configured) return false;
  const key = `bhg:blob:${namespace}:${storageFileName}`;
  const res = await runRemoteKvCommand(["SET", key, buffer.toString("base64")], 1e4);
  if ("error" in res) {
    console.error(`[BHG-STORAGE] Failed persisting remote blob ${key}:`, res.error);
    return false;
  }
  return true;
}
async function loadPersistedBlob(namespace, storageFileName) {
  const cfg = getRemoteKvConfig();
  if (!cfg.configured) return null;
  const key = `bhg:blob:${namespace}:${storageFileName}`;
  const res = await runRemoteKvCommand(["GET", key], 1e4);
  if (!res.ok || typeof res.result !== "string" || !res.result) {
    return null;
  }
  try {
    return Buffer.from(res.result, "base64");
  } catch {
    return null;
  }
}
async function deletePersistedBlob(namespace, storageFileName) {
  const cfg = getRemoteKvConfig();
  if (!cfg.configured) return;
  const key = `bhg:blob:${namespace}:${storageFileName}`;
  await runRemoteKvCommand(["DEL", key], 5e3).catch(() => {
  });
}
function computeSha256(payload) {
  return crypto.createHash("sha256").update(payload, "utf-8").digest("hex");
}
function wrapIntegrityEnvelope(data) {
  const serializedData = JSON.stringify(data);
  const sha256 = computeSha256(serializedData);
  const envelope = {
    schemaVersion: 1,
    savedAt: (/* @__PURE__ */ new Date()).toISOString(),
    sha256,
    data
  };
  return { raw: JSON.stringify(envelope), envelope };
}
function unwrapIntegrityEnvelope(raw, validator) {
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && "schemaVersion" in parsed && parsed.schemaVersion === 1 && "data" in parsed && typeof parsed.sha256 === "string") {
      const expectedHash = computeSha256(JSON.stringify(parsed.data));
      if (expectedHash !== parsed.sha256) {
        return { ok: false, reason: "Checksum mismatch (corrupted database payload)." };
      }
      if (!validator(parsed.data)) {
        return { ok: false, reason: "Database integrity schema check failed." };
      }
      return {
        ok: true,
        data: parsed.data,
        savedAt: typeof parsed.savedAt === "string" ? parsed.savedAt : null
      };
    }
    if (validator(parsed)) {
      return { ok: true, data: parsed, savedAt: null };
    }
    return { ok: false, reason: "Unrecognized or incomplete database structure." };
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : "Malformed JSON payload." };
  }
}
function writeFileAtomically(filePath, content) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${filePath}.${process.pid}.${crypto.randomBytes(3).toString("hex")}.tmp`;
  fs.writeFileSync(tmpPath, content, "utf-8");
  fs.renameSync(tmpPath, filePath);
}
function countLocalBackups(dataDir) {
  const backupDir = path.join(dataDir, "backups");
  if (!fs.existsSync(backupDir)) return 0;
  try {
    return fs.readdirSync(backupDir).filter((name) => name.endsWith(".json") && name.startsWith("bhg-lms.")).length;
  } catch {
    return 0;
  }
}
function listLocalBackupsNewestFirst(dataDir) {
  const backupDir = path.join(dataDir, "backups");
  if (!fs.existsSync(backupDir)) return [];
  try {
    return fs.readdirSync(backupDir).filter((name) => name.endsWith(".json") && name.startsWith("bhg-lms.")).map((name) => {
      const full = path.join(backupDir, name);
      const stat = fs.statSync(full);
      return { full, mtimeMs: stat.mtimeMs };
    }).sort((a, b) => b.mtimeMs - a.mtimeMs).map((item) => item.full);
  } catch {
    return [];
  }
}
function writeRotatingLocalBackup(dataDir, jsonContent, maxAutoBackups = 8) {
  try {
    const backupDir = path.join(dataDir, "backups");
    if (!fs.existsSync(backupDir)) {
      fs.mkdirSync(backupDir, { recursive: true });
    }
    const stamp = (/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-");
    const target = path.join(backupDir, `bhg-lms.auto-${stamp}.json`);
    writeFileAtomically(target, jsonContent);
    const autoFiles = fs.readdirSync(backupDir).filter((name) => name.startsWith("bhg-lms.auto-") && name.endsWith(".json")).map((name) => {
      const full = path.join(backupDir, name);
      return { full, mtimeMs: fs.statSync(full).mtimeMs };
    }).sort((a, b) => b.mtimeMs - a.mtimeMs);
    for (const stale of autoFiles.slice(maxAutoBackups)) {
      try {
        fs.unlinkSync(stale.full);
      } catch {
      }
    }
  } catch {
  }
}

// src/server/db.ts
var BUNDLED_DATA_DIR = path2.resolve(process.cwd(), "data");
var resolvedDataDirCache = null;
function isDirWritable(dirPath) {
  try {
    if (!fs2.existsSync(dirPath)) {
      fs2.mkdirSync(dirPath, { recursive: true });
    }
    fs2.accessSync(dirPath, fs2.constants.W_OK);
    const probe = path2.join(dirPath, `.write-probe-${process.pid}-${crypto2.randomBytes(4).toString("hex")}`);
    fs2.writeFileSync(probe, "1", "utf-8");
    fs2.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}
function resolveWritableDataDir() {
  if (resolvedDataDirCache) {
    return resolvedDataDirCache;
  }
  const customDir = process.env.BHG_DATA_DIR?.trim();
  if (customDir && isDirWritable(customDir)) {
    resolvedDataDirCache = customDir;
    return resolvedDataDirCache;
  }
  if (process.env.VERCEL !== "1" && isDirWritable(BUNDLED_DATA_DIR)) {
    resolvedDataDirCache = BUNDLED_DATA_DIR;
    return resolvedDataDirCache;
  }
  const tmpDir = "/tmp/bhg-data";
  if (!fs2.existsSync(tmpDir)) {
    fs2.mkdirSync(tmpDir, { recursive: true });
  }
  const tmpDbFile = path2.join(tmpDir, "bhg-lms.json");
  const bundledDbFile = path2.join(BUNDLED_DATA_DIR, "bhg-lms.json");
  if (!fs2.existsSync(tmpDbFile) && fs2.existsSync(bundledDbFile)) {
    try {
      fs2.copyFileSync(bundledDbFile, tmpDbFile);
    } catch {
    }
  }
  resolvedDataDirCache = tmpDir;
  return resolvedDataDirCache;
}
function getDbFilePath() {
  return path2.join(resolveWritableDataDir(), "bhg-lms.json");
}
var FALLBACK_SESSION_SECRET = crypto2.randomBytes(32).toString("hex");
var warnedMissingSecret = false;
function getSessionSecret() {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  if (!warnedMissingSecret && (process.env.NODE_ENV === "production" || process.env.VERCEL === "1")) {
    warnedMissingSecret = true;
    console.warn(
      "[BHG-SECURITY] SESSION_SECRET environment variable (>=16 chars) is not set. Using ephemeral fallback secret; sessions will not survive cold starts across serverless instances."
    );
  }
  return FALLBACK_SESSION_SECRET;
}
function ensureDataDir() {
  const dir = resolveWritableDataDir();
  if (!fs2.existsSync(dir)) {
    fs2.mkdirSync(dir, { recursive: true });
  }
}
function createInitialDb() {
  return {
    users: [],
    courses: SEED_COURSES,
    enrollments: [],
    assignments: [],
    discussions: [],
    liveSessions: SEED_LIVE_SESSIONS,
    liveMessages: SEED_LIVE_MESSAGES,
    admissions: [],
    examDates: SEED_EXAM_DATES,
    payments: [],
    routineSlots: SEED_ROUTINE_SLOTS,
    virtualClassrooms: [],
    classroomAttendance: [],
    classroomMaterials: [],
    classroomMessages: [],
    reminders: [],
    teacherApplications: [],
    passwordResets: [],
    adminConfig: {}
  };
}
var cachedDb = null;
var lastLocalBackupMs = 0;
var lastBackedUpRecordCount = -1;
var lastSavedAtIso = null;
var lastHydratedAtIso = null;
var lastHydratedAtMs = 0;
var lastStorageError = null;
var integrityOkFlag = true;
var pendingRemoteWrite = Promise.resolve();
var remoteSeedChecked = false;
var REMOTE_DB_KEY = "bhg:lms:db:v1";
var REMOTE_BACKUP_LATEST_KEY = "bhg:lms:backup:latest";
var REMOTE_BACKUP_INITIAL_KEY = "bhg:lms:backup:initial";
function isValidPartialDbObject(candidate) {
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
    return false;
  }
  const obj = candidate;
  const hasCoreCollection = Array.isArray(obj.users) || Array.isArray(obj.courses);
  if (!hasCoreCollection) {
    return false;
  }
  const arrayKeys = [
    "users",
    "courses",
    "enrollments",
    "assignments",
    "discussions",
    "liveSessions",
    "liveMessages",
    "admissions",
    "examDates",
    "payments",
    "routineSlots",
    "virtualClassrooms",
    "classroomAttendance",
    "classroomMaterials",
    "classroomMessages",
    "reminders",
    "teacherApplications",
    "passwordResets"
  ];
  for (const key of arrayKeys) {
    if (key in obj && obj[key] !== void 0 && !Array.isArray(obj[key])) {
      return false;
    }
  }
  return true;
}
function countCriticalRecords(db) {
  return db.users.length + db.payments.length + db.admissions.length + db.enrollments.length + db.assignments.length + db.virtualClassrooms.length + db.teacherApplications.length;
}
function isRemoteStorageConfigured() {
  return getRemoteKvConfig().configured;
}
function getStorageDiagnostics() {
  const kv = getRemoteKvConfig();
  const dataDir = resolveWritableDataDir();
  const isTmp = dataDir.startsWith("/tmp");
  const backend = kv.configured ? "upstash_kv" : isTmp ? "ephemeral_tmp" : "local_persistent_disk";
  return {
    backend,
    durable: kv.configured || !isTmp,
    remoteConfigured: kv.configured,
    lastSavedAt: lastSavedAtIso,
    lastHydratedAt: lastHydratedAtIso,
    lastError: lastStorageError,
    integrityOk: integrityOkFlag,
    backupCount: countLocalBackups(dataDir)
  };
}
function mergeCoursesWithSeeds(existingCourses) {
  const seedMap = new Map(SEED_COURSES.map((c) => [c.id, c]));
  const updated = existingCourses.map((c) => {
    const seed = seedMap.get(c.id);
    const level = c.level || seed?.level || "JHS / BECE";
    const category = c.category || seed?.category || "core";
    const shsProgramme = c.shsProgramme || seed?.shsProgramme;
    const defaultClass = level === "Upper Primary" ? "Basic 4 \u2013 Basic 6" : level === "SHS / WASSCE" ? "SHS 1 \u2013 SHS 3" : "JHS 1 \u2013 JHS 3";
    const defaultProgramme = level === "SHS / WASSCE" && category === "elective" && shsProgramme ? `${shsProgramme === "Science" ? "General Science" : shsProgramme} Programme` : category === "core" ? "Core Subjects" : "Elective Subjects";
    const nextTitle = c.id === "wassce-core-science-social" && c.title.includes("Integrated Science") ? c.title.replace(/Integrated Science/g, "General Science") : c.title;
    const nextSubject = c.id === "wassce-core-science-social" && c.subject.includes("Integrated Science") ? c.subject.replace(/Integrated Science/g, "General Science") : c.subject;
    const nextSubjectName = c.id === "wassce-core-science-social" && (c.subjectName || nextSubject).includes("Integrated Science") ? (c.subjectName || nextSubject).replace(/Integrated Science/g, "General Science") : c.subjectName || nextSubject;
    return {
      ...c,
      title: nextTitle,
      subject: nextSubject,
      category,
      shsProgramme,
      class: c.class || defaultClass,
      programme: c.programme || defaultProgramme,
      subjectName: nextSubjectName
    };
  });
  const existingIds = new Set(updated.map((c) => c.id));
  const missingSeeds = SEED_COURSES.filter((s) => !existingIds.has(s.id)).map((s) => ({
    ...s,
    class: s.level === "Upper Primary" ? "Basic 4 \u2013 Basic 6" : s.level === "SHS / WASSCE" ? "SHS 1 \u2013 SHS 3" : "JHS 1 \u2013 JHS 3",
    programme: s.level === "SHS / WASSCE" && s.category === "elective" && s.shsProgramme ? `${s.shsProgramme === "Science" ? "General Science" : s.shsProgramme} Programme` : s.category === "core" ? "Core Subjects" : "Elective Subjects",
    subjectName: s.subject
  }));
  return [...updated, ...missingSeeds];
}
function normalizeParsedDb(parsed) {
  const rawCourses = Array.isArray(parsed.courses) && parsed.courses.length > 0 ? parsed.courses : SEED_COURSES;
  const rawRoutineSlots = Array.isArray(parsed.routineSlots) && parsed.routineSlots.length > 0 ? parsed.routineSlots : SEED_ROUTINE_SLOTS;
  const routineSlots = rawRoutineSlots.map((slot) => {
    const cleaned = {
      id: slot.id,
      day: slot.day,
      timeSlot: slot.timeSlot,
      track: slot.track,
      subject: slot.id === "rtn-shs-thu" && slot.subject.includes("Integrated Science") ? slot.subject.replace(/Integrated Science/g, "General Science") : slot.subject,
      activityType: slot.activityType,
      title: slot.title,
      lmsPath: slot.lmsPath,
      instructorName: slot.instructorName,
      classroomId: slot.classroomId,
      classroomJoinPath: slot.classroomJoinPath,
      classroomScheduledAt: slot.classroomScheduledAt
    };
    return cleaned;
  });
  const existingClassrooms = Array.isArray(parsed.virtualClassrooms) ? parsed.virtualClassrooms.map((c) => ({
    ...c,
    assignedTeacherIds: Array.isArray(c.assignedTeacherIds) ? c.assignedTeacherIds : [],
    teacherNames: Array.isArray(c.teacherNames) ? c.teacherNames : [],
    recipientUserIds: Array.isArray(c.recipientUserIds) ? c.recipientUserIds : [],
    admittedStudentIds: Array.isArray(c.admittedStudentIds) ? c.admittedStudentIds : [],
    mutedParticipantIds: Array.isArray(c.mutedParticipantIds) ? c.mutedParticipantIds : [],
    cameraBlockedParticipantIds: Array.isArray(c.cameraBlockedParticipantIds) ? c.cameraBlockedParticipantIds : [],
    raisedHandParticipantIds: Array.isArray(c.raisedHandParticipantIds) ? c.raisedHandParticipantIds : [],
    removedParticipantIds: Array.isArray(c.removedParticipantIds) ? c.removedParticipantIds : [],
    maxParticipants: typeof c.maxParticipants === "number" ? c.maxParticipants : 100
  })) : [];
  if (existingClassrooms.length === 0 && Array.isArray(parsed.scheduledMeetings) && parsed.scheduledMeetings.length > 0) {
    for (const legacy of parsed.scheduledMeetings) {
      const legacyId = typeof legacy.id === "string" && legacy.id ? legacy.id : `cls-${crypto2.randomBytes(4).toString("hex")}`;
      const roomId = legacyId.startsWith("cls-") ? legacyId : `cls-${legacyId}`;
      existingClassrooms.push({
        id: roomId,
        roomName: `bhg-${roomId.replace(/[^a-zA-Z0-9_-]/g, "")}`,
        joinPath: `/classroom?room=${encodeURIComponent(roomId)}`,
        courseId: String(legacy.courseId || ""),
        courseTitle: String(legacy.courseTitle || "B.H.G Course"),
        subjectName: String(legacy.subjectName || "General Subject"),
        level: legacy.level || "JHS / BECE",
        className: typeof legacy.className === "string" ? legacy.className : void 0,
        category: typeof legacy.category === "string" ? legacy.category : void 0,
        programme: typeof legacy.programme === "string" ? legacy.programme : void 0,
        businessOption: typeof legacy.businessOption === "string" ? legacy.businessOption : void 0,
        topic: String(legacy.topic || "Scheduled Live Lesson"),
        date: String(legacy.date || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10)),
        time: String(legacy.time || "16:00"),
        startTimeIso: String(legacy.startTimeIso || (/* @__PURE__ */ new Date()).toISOString()),
        durationMinutes: Number(legacy.durationMinutes) || 60,
        maxParticipants: 100,
        status: "scheduled",
        reminderLeadMinutes: Number(legacy.reminderLeadMinutes) || 15,
        remindAtIso: String(legacy.remindAtIso || (/* @__PURE__ */ new Date()).toISOString()),
        reminderStatus: legacy.reminderStatus === "delivered" ? "delivered" : "scheduled",
        deliveredAt: typeof legacy.deliveredAt === "string" ? legacy.deliveredAt : void 0,
        reminderId: typeof legacy.reminderId === "string" ? legacy.reminderId : void 0,
        assignedTeacherIds: [],
        teacherNames: Array.isArray(legacy.teacherNames) ? legacy.teacherNames.map(String) : [],
        studentCount: Number(legacy.studentCount) || 0,
        teacherCount: Number(legacy.teacherCount) || 0,
        recipientUserIds: Array.isArray(legacy.recipientUserIds) ? legacy.recipientUserIds.map(String) : [],
        admittedStudentIds: [],
        mutedParticipantIds: [],
        cameraBlockedParticipantIds: [],
        raisedHandParticipantIds: [],
        removedParticipantIds: [],
        createdByUserId: String(legacy.createdByUserId || "admin"),
        createdByName: String(legacy.createdByName || "B.H.G Administration"),
        createdAt: String(legacy.createdAt || (/* @__PURE__ */ new Date()).toISOString()),
        updatedAt: String(legacy.updatedAt || (/* @__PURE__ */ new Date()).toISOString())
      });
    }
  }
  const sanitizedReminders = Array.isArray(parsed.reminders) ? parsed.reminders.map((r) => ({
    id: r.id,
    classroomId: r.classroomId,
    classroomJoinPath: r.classroomJoinPath || (r.classroomId ? `/classroom?room=${encodeURIComponent(r.classroomId)}` : "/classroom"),
    routineSlotId: r.routineSlotId,
    routineDay: r.routineDay,
    courseId: r.courseId,
    matchedCourseIds: r.matchedCourseIds,
    courseTitle: r.courseTitle,
    subject: r.subject,
    level: r.level,
    className: r.className,
    category: r.category,
    programme: r.programme,
    businessOption: r.businessOption,
    lessonId: r.lessonId,
    lessonTitle: r.lessonTitle,
    scheduledTime: r.scheduledTime,
    date: r.date,
    time: r.time,
    startTimeIso: r.startTimeIso,
    durationMinutes: r.durationMinutes,
    reminderLeadMinutes: r.reminderLeadMinutes,
    remindAtIso: r.remindAtIso,
    reminderStatus: r.reminderStatus,
    deliveredAt: r.deliveredAt,
    recipientUserIds: Array.isArray(r.recipientUserIds) ? r.recipientUserIds : [],
    recipientEmails: Array.isArray(r.recipientEmails) ? r.recipientEmails : [],
    teacherNames: Array.isArray(r.teacherNames) ? r.teacherNames : [],
    studentCount: Number(r.studentCount) || 0,
    teacherCount: Number(r.teacherCount) || 0,
    studentReminderMessage: r.studentReminderMessage,
    teacherReminderMessage: r.teacherReminderMessage,
    readByUserIds: Array.isArray(r.readByUserIds) ? r.readByUserIds : [],
    createdBy: r.createdBy,
    createdAt: r.createdAt
  })) : [];
  return {
    users: Array.isArray(parsed.users) ? parsed.users : [],
    courses: mergeCoursesWithSeeds(rawCourses),
    enrollments: Array.isArray(parsed.enrollments) ? parsed.enrollments : [],
    assignments: Array.isArray(parsed.assignments) ? parsed.assignments : [],
    discussions: Array.isArray(parsed.discussions) ? parsed.discussions : [],
    liveSessions: Array.isArray(parsed.liveSessions) && parsed.liveSessions.length > 0 ? parsed.liveSessions : SEED_LIVE_SESSIONS,
    liveMessages: Array.isArray(parsed.liveMessages) ? parsed.liveMessages : SEED_LIVE_MESSAGES,
    admissions: Array.isArray(parsed.admissions) ? parsed.admissions : [],
    examDates: Array.isArray(parsed.examDates) ? parsed.examDates : SEED_EXAM_DATES,
    payments: Array.isArray(parsed.payments) ? parsed.payments : [],
    routineSlots,
    virtualClassrooms: existingClassrooms,
    classroomAttendance: Array.isArray(parsed.classroomAttendance) ? parsed.classroomAttendance : [],
    classroomMaterials: Array.isArray(parsed.classroomMaterials) ? parsed.classroomMaterials : [],
    classroomMessages: Array.isArray(parsed.classroomMessages) ? parsed.classroomMessages : [],
    reminders: sanitizedReminders,
    teacherApplications: Array.isArray(parsed.teacherApplications) ? parsed.teacherApplications : [],
    passwordResets: Array.isArray(parsed.passwordResets) ? parsed.passwordResets : [],
    adminConfig: parsed.adminConfig && typeof parsed.adminConfig === "object" ? parsed.adminConfig : {}
  };
}
function readAndVerifyLocalDbFile(filePath) {
  if (!fs2.existsSync(filePath)) return null;
  try {
    const raw = fs2.readFileSync(filePath, "utf-8");
    const checksumPath = `${filePath}.sha256`;
    if (fs2.existsSync(checksumPath)) {
      const expected = fs2.readFileSync(checksumPath, "utf-8").trim();
      const actual = computeSha256(raw);
      if (expected && actual !== expected) {
        console.error(`[BHG-DB] Checksum mismatch detected on ${filePath}; attempting backup recovery.`);
        return null;
      }
    }
    const unwrapped = unwrapIntegrityEnvelope(raw, isValidPartialDbObject);
    if ("reason" in unwrapped) {
      console.error(`[BHG-DB] Integrity check failed on ${filePath}: ${unwrapped.reason}`);
      return null;
    }
    return normalizeParsedDb(unwrapped.data);
  } catch (err) {
    console.error(`[BHG-DB] Failed reading ${filePath}:`, err instanceof Error ? err.message : err);
    return null;
  }
}
function writeLocalDbWithIntegrity(db, skipRemote = false) {
  ensureDataDir();
  const dataDir = resolveWritableDataDir();
  const dbFile = getDbFilePath();
  const serialized = JSON.stringify(db, null, 2);
  const nowMs = Date.now();
  const currentRecordCount = countCriticalRecords(db);
  const shouldWriteBackup = fs2.existsSync(dbFile) && (lastLocalBackupMs === 0 || nowMs - lastLocalBackupMs >= 6e4 || currentRecordCount > lastBackedUpRecordCount);
  if (shouldWriteBackup) {
    try {
      const prevRaw = fs2.readFileSync(dbFile, "utf-8");
      if (prevRaw.length > 20) {
        writeRotatingLocalBackup(dataDir, prevRaw, 8);
        lastLocalBackupMs = nowMs;
        lastBackedUpRecordCount = currentRecordCount;
      }
    } catch {
    }
  }
  writeFileAtomically(dbFile, serialized);
  writeFileAtomically(`${dbFile}.sha256`, computeSha256(serialized));
  lastSavedAtIso = (/* @__PURE__ */ new Date()).toISOString();
  integrityOkFlag = true;
  if (!skipRemote && isRemoteStorageConfigured()) {
    const { raw } = wrapIntegrityEnvelope(db);
    pendingRemoteWrite = pendingRemoteWrite.then(async () => {
      const current = await runRemoteKvCommand(["GET", REMOTE_DB_KEY]);
      if (current.ok && typeof current.result === "string" && current.result.length > 20) {
        await runRemoteKvCommand(["SET", REMOTE_BACKUP_LATEST_KEY, current.result]);
      }
      const saved = await runRemoteKvCommand(["SET", REMOTE_DB_KEY, raw]);
      if ("error" in saved) {
        lastStorageError = saved.error;
        console.error("[BHG-DB] Remote KV write failed:", saved.error);
      } else {
        lastStorageError = null;
        lastSavedAtIso = (/* @__PURE__ */ new Date()).toISOString();
      }
    }).catch((err) => {
      lastStorageError = err instanceof Error ? err.message : "Remote persistence error.";
      console.error("[BHG-DB] Remote persistence queue error:", lastStorageError);
    });
  }
}
function getDb() {
  if (cachedDb) {
    return cachedDb;
  }
  ensureDataDir();
  const dataDir = resolveWritableDataDir();
  const dbFile = getDbFilePath();
  const primary = readAndVerifyLocalDbFile(dbFile);
  if (primary) {
    cachedDb = primary;
    integrityOkFlag = true;
    return cachedDb;
  }
  const backups = listLocalBackupsNewestFirst(dataDir);
  for (const backupPath of backups) {
    const recovered = readAndVerifyLocalDbFile(backupPath);
    if (recovered) {
      console.warn(`[BHG-DB] Recovered database from verified backup: ${path2.basename(backupPath)}`);
      cachedDb = recovered;
      try {
        writeLocalDbWithIntegrity(recovered, true);
      } catch {
      }
      return cachedDb;
    }
  }
  const bundledFile = path2.join(BUNDLED_DATA_DIR, "bhg-lms.json");
  if (bundledFile !== dbFile) {
    const fromBundle = readAndVerifyLocalDbFile(bundledFile);
    if (fromBundle) {
      cachedDb = fromBundle;
      try {
        writeLocalDbWithIntegrity(fromBundle, true);
      } catch {
      }
      return cachedDb;
    }
  }
  const initial = createInitialDb();
  try {
    writeLocalDbWithIntegrity(initial, true);
  } catch {
  }
  cachedDb = initial;
  return cachedDb;
}
async function hydrateDbFromRemote(force = false) {
  if (!isRemoteStorageConfigured()) {
    return getDb();
  }
  try {
    await pendingRemoteWrite;
    const nowMs = Date.now();
    const freshnessWindowMs = process.env.VERCEL === "1" ? 1500 : 1e4;
    if (!force && cachedDb && nowMs - lastHydratedAtMs < freshnessWindowMs) {
      return cachedDb;
    }
    const remote = await runRemoteKvCommand(["GET", REMOTE_DB_KEY]);
    if ("error" in remote) {
      lastStorageError = remote.error;
      return getDb();
    }
    if (typeof remote.result === "string" && remote.result.length > 2) {
      const unwrapped = unwrapIntegrityEnvelope(remote.result, isValidPartialDbObject);
      if (!("reason" in unwrapped)) {
        const normalized = normalizeParsedDb(unwrapped.data);
        cachedDb = normalized;
        lastHydratedAtIso = (/* @__PURE__ */ new Date()).toISOString();
        lastHydratedAtMs = Date.now();
        lastStorageError = null;
        integrityOkFlag = true;
        try {
          writeLocalDbWithIntegrity(normalized, true);
        } catch {
        }
        return normalized;
      }
      console.error("[BHG-DB] Primary remote KV payload failed integrity check; attempting backup restore:", unwrapped.reason);
      const backup = await runRemoteKvCommand(["GET", REMOTE_BACKUP_LATEST_KEY]);
      if (backup.ok && typeof backup.result === "string") {
        const recovered = unwrapIntegrityEnvelope(backup.result, isValidPartialDbObject);
        if (!("reason" in recovered)) {
          const normalized = normalizeParsedDb(recovered.data);
          cachedDb = normalized;
          lastHydratedAtIso = (/* @__PURE__ */ new Date()).toISOString();
          lastHydratedAtMs = Date.now();
          lastStorageError = "Recovered primary cloud DB from latest verified cloud backup.";
          await runRemoteKvCommand(["SET", REMOTE_DB_KEY, backup.result]);
          return normalized;
        }
      }
      integrityOkFlag = false;
      lastStorageError = unwrapped.reason;
      return getDb();
    }
    const localDb = getDb();
    if (!remoteSeedChecked) {
      remoteSeedChecked = true;
      const { raw } = wrapIntegrityEnvelope(localDb);
      const nxResult = await runRemoteKvCommand(["SET", REMOTE_DB_KEY, raw, "NX"]);
      if (nxResult.ok && nxResult.result === "OK") {
        await runRemoteKvCommand(["SET", REMOTE_BACKUP_INITIAL_KEY, raw, "NX"]);
        lastHydratedAtIso = (/* @__PURE__ */ new Date()).toISOString();
        lastHydratedAtMs = Date.now();
        lastStorageError = null;
      } else if (nxResult.ok && nxResult.result === null) {
        return hydrateDbFromRemote(true);
      }
    }
    return localDb;
  } catch (err) {
    lastStorageError = err instanceof Error ? err.message : "Remote hydration error.";
    console.error("[BHG-DB] Unexpected hydration error; falling back to local DB:", lastStorageError);
    return getDb();
  }
}
async function flushPendingDbWrites() {
  await pendingRemoteWrite;
}
function saveDb(db) {
  if (!isValidPartialDbObject(db)) {
    integrityOkFlag = false;
    throw new Error("Refusing to persist invalid database structure.");
  }
  cachedDb = db;
  writeLocalDbWithIntegrity(db, false);
}
function hashPassword(password, existingSalt) {
  const salt = existingSalt || crypto2.randomBytes(16).toString("hex");
  const derived = crypto2.scryptSync(password, salt, 64).toString("hex");
  return { hash: derived, salt };
}
function verifyPassword(password, hash, salt) {
  if (typeof password !== "string" || typeof hash !== "string" || typeof salt !== "string" || !hash || !salt) {
    return false;
  }
  try {
    const derived = crypto2.scryptSync(password, salt, 64);
    const expected = Buffer.from(hash, "hex");
    if (derived.length !== expected.length) {
      return false;
    }
    return crypto2.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}
function safeCompareStrings(a, b) {
  const bufA = Buffer.from(a, "utf-8");
  const bufB = Buffer.from(b, "utf-8");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto2.timingSafeEqual(bufA, bufB);
}
function signSessionToken(user) {
  const payload = {
    userId: user.id,
    role: user.role,
    name: user.name,
    email: user.email,
    exp: Date.now() + 24 * 60 * 60 * 1e3
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf-8").toString("base64url");
  const sig = crypto2.createHmac("sha256", getSessionSecret()).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}
function verifySessionToken(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto2.createHmac("sha256", getSessionSecret()).update(encoded).digest("base64url");
  if (!safeCompareStrings(sig, expectedSig)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf-8"));
    if (!payload.userId || !payload.exp || payload.exp < Date.now()) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}
function toPublicUser(user) {
  const teacherStatus = user.role === "instructor" ? user.teacherStatus || "Pending Verification" : user.teacherStatus;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    gradeLevel: user.gradeLevel,
    shsProgramme: user.shsProgramme,
    subjectSpecialization: user.subjectSpecialization,
    assignedSubjects: Array.isArray(user.assignedSubjects) ? user.assignedSubjects : void 0,
    teacherStatus,
    isSuspended: Boolean(user.isSuspended),
    suspensionReason: user.suspensionReason,
    teacherApplicationId: user.teacherApplicationId,
    phone: user.phone,
    schoolOrInstitution: user.schoolOrInstitution,
    qualifications: user.qualifications,
    grantedCourseIds: Array.isArray(user.grantedCourseIds) ? user.grantedCourseIds : [],
    subjectAccess: user.subjectAccess && typeof user.subjectAccess === "object" ? user.subjectAccess : {},
    createdAt: user.createdAt
  };
}
function sanitizeText(value, maxLength) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

// src/server/gemini.ts
import { GoogleGenAI } from "@google/genai";
var cachedClient = null;
var cachedTtsClient = null;
function resolveGeminiApiKey() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    throw new Error(
      "GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets."
    );
  }
  return apiKey;
}
function getGeminiClient() {
  const apiKey = resolveGeminiApiKey();
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    });
  }
  return cachedClient;
}
function getGeminiTtsClient() {
  const apiKey = resolveGeminiApiKey();
  if (!cachedTtsClient) {
    cachedTtsClient = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    });
  }
  return cachedTtsClient;
}

// src/server/mailer.ts
import nodemailer from "nodemailer";
function escapeHtml(value) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function isResendConfigured() {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}
function isSmtpConfigured() {
  return Boolean(
    process.env.SMTP_HOST?.trim() && process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim()
  );
}
function isEmailDeliveryConfigured() {
  return isResendConfigured() || isSmtpConfigured();
}
function getEmailSenderAddress() {
  return process.env.SMTP_FROM?.trim() || process.env.RESEND_FROM?.trim() || process.env.SMTP_USER?.trim() || "B.H.G Education Consult <no-reply@bhgeduconsult.com>";
}
async function sendPasswordResetEmail(params) {
  const from = getEmailSenderAddress();
  const subject = "B.H.G Education Consult \u2014 Password Recovery Code";
  const safeName = escapeHtml(params.recipientName || "Learner");
  const safeRole = escapeHtml(params.roleLabel);
  const safeCode = escapeHtml(params.code);
  const safeResetUrl = escapeHtml(params.resetUrl);
  const textBody = [
    `Hello ${params.recipientName},`,
    "",
    `We received a request to reset the password for your B.H.G Education Consult ${params.roleLabel} account.`,
    "",
    `Your one-time 6-digit recovery code is: ${params.code}`,
    "This code expires in 15 minutes and can only be used once.",
    "",
    `Or open the direct reset link below:`,
    params.resetUrl,
    "",
    "If you did not request a password reset, you can safely ignore this message.",
    "",
    "B.H.G Education Consult \u2014 Nationwide, Ghana"
  ].join("\n");
  const htmlBody = `
    <div style="font-family: Georgia, serif; max-width: 560px; margin: 0 auto; color: #162447; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 12px; padding: 28px;">
      <p style="font-family: Arial, sans-serif; font-size: 11px; font-weight: bold; letter-spacing: 0.18em; text-transform: uppercase; color: #B4832E; margin: 0 0 8px;">
        B.H.G Education Consult \xB7 ${safeRole} Portal
      </p>
      <h1 style="font-size: 22px; margin: 0 0 16px; color: #162447;">Password Recovery</h1>
      <p style="font-family: Arial, sans-serif; font-size: 14px; line-height: 1.6; margin: 0 0 16px;">
        Hello ${safeName}, we received a request to reset the password for your ${safeRole} account.
      </p>
      <div style="background: #F9F8F5; border: 1px solid #d4af37; border-radius: 10px; padding: 16px; text-align: center; margin: 20px 0;">
        <p style="font-family: Arial, sans-serif; font-size: 12px; color: #475569; margin: 0 0 6px;">
          One-Time 6-Digit Recovery Code (expires in 15 minutes)
        </p>
        <p style="font-family: monospace; font-size: 28px; font-weight: bold; letter-spacing: 0.25em; margin: 0; color: #162447;">
          ${safeCode}
        </p>
      </div>
      <p style="font-family: Arial, sans-serif; font-size: 14px; line-height: 1.6; margin: 0 0 18px;">
        You can enter this 6-digit code in the portal or click the direct recovery button below:
      </p>
      <p style="margin: 0 0 24px;">
        <a href="${safeResetUrl}" style="display: inline-block; font-family: Arial, sans-serif; background: #162447; color: #ffffff; text-decoration: none; font-size: 14px; font-weight: 600; padding: 12px 22px; border-radius: 8px;">
          Reset Account Password
        </a>
      </p>
      <p style="font-family: Arial, sans-serif; font-size: 12px; color: #64748b; line-height: 1.5; margin: 0;">
        If you did not request a password reset, please ignore this email. Your existing password remains unchanged.
      </p>
    </div>
  `;
  if (isResendConfigured()) {
    try {
      const apiKey = process.env.RESEND_API_KEY.trim();
      const resp = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          from,
          to: [params.toEmail],
          subject,
          text: textBody,
          html: htmlBody
        })
      });
      if (!resp.ok) {
        const errText = await resp.text();
        return { delivered: false, provider: "resend", error: `Resend HTTP ${resp.status}: ${errText}` };
      }
      return { delivered: true, provider: "resend" };
    } catch (err) {
      return {
        delivered: false,
        provider: "resend",
        error: err instanceof Error ? err.message : "Resend request failed."
      };
    }
  }
  if (isSmtpConfigured()) {
    try {
      const port = Number(process.env.SMTP_PORT || "587") || 587;
      const secure = port === 465 || process.env.SMTP_SECURE === "true";
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST.trim(),
        port,
        secure,
        auth: {
          user: process.env.SMTP_USER.trim(),
          pass: process.env.SMTP_PASS.trim()
        }
      });
      await transporter.sendMail({
        from,
        to: params.toEmail,
        subject,
        text: textBody,
        html: htmlBody
      });
      return { delivered: true, provider: "smtp" };
    } catch (err) {
      return {
        delivered: false,
        provider: "smtp",
        error: err instanceof Error ? err.message : "SMTP delivery failed."
      };
    }
  }
  return { delivered: false, error: "Email delivery provider is not configured." };
}

// src/server/classrooms.ts
import crypto3 from "node:crypto";
import fs3 from "node:fs";
import path3 from "node:path";
import { Type } from "@google/genai";

// src/server/livekit.ts
import { AccessToken, RoomServiceClient, TrackSource } from "livekit-server-sdk";
var MAX_CLASSROOM_PARTICIPANTS = 100;
function normalizeWsUrl(raw) {
  return raw.trim().replace(/\/+$/, "");
}
function toHttpUrl(wsUrl) {
  if (wsUrl.startsWith("wss://")) return `https://${wsUrl.slice(6)}`;
  if (wsUrl.startsWith("ws://")) return `http://${wsUrl.slice(5)}`;
  return wsUrl;
}
function getLiveKitConfig() {
  const wsUrl = normalizeWsUrl(process.env.LIVEKIT_URL || "");
  const apiKey = (process.env.LIVEKIT_API_KEY || "").trim();
  const apiSecret = (process.env.LIVEKIT_API_SECRET || "").trim();
  const configured = Boolean(wsUrl && apiKey && apiSecret && /^wss?:\/\//i.test(wsUrl));
  return {
    wsUrl,
    httpUrl: wsUrl ? toHttpUrl(wsUrl) : "",
    apiKey,
    apiSecret,
    configured
  };
}
function getLiveKitPublicStatus() {
  const cfg = getLiveKitConfig();
  return {
    configured: true,
    livekitConfigured: cfg.configured,
    mode: cfg.configured ? "livekit" : "builtin_webrtc",
    wsUrlConfigured: Boolean(cfg.wsUrl && /^wss?:\/\//i.test(cfg.wsUrl)),
    maxParticipantsPerRoom: cfg.configured ? MAX_CLASSROOM_PARTICIPANTS : 16,
    provider: cfg.configured ? "livekit" : "builtin_webrtc",
    message: cfg.configured ? "B.H.G Virtual Classroom is running on LiveKit WebRTC SFU for large live sessions." : "B.H.G Built-In Native WebRTC Classroom is active and ready for live video, audio-only, screen sharing, whiteboard, chat, and host moderation with zero external keys required. (Optional: add LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET anytime to scale to large SFU rooms.)"
  };
}
function createRoomService() {
  const cfg = getLiveKitConfig();
  if (!cfg.configured) return null;
  return new RoomServiceClient(cfg.httpUrl, cfg.apiKey, cfg.apiSecret);
}
async function ensureLiveKitRoom(roomName, maxParticipants = MAX_CLASSROOM_PARTICIPANTS) {
  const client = createRoomService();
  if (!client) return;
  const capped = Math.max(2, Math.min(MAX_CLASSROOM_PARTICIPANTS, maxParticipants));
  try {
    await client.createRoom({
      name: roomName,
      emptyTimeout: 600,
      maxParticipants: capped
    });
  } catch (err) {
    console.warn("[BHG-LIVEKIT] Room create/ensure warning:", err instanceof Error ? err.message : err);
  }
}
async function mintClassroomToken(input) {
  const cfg = getLiveKitConfig();
  if (!cfg.configured) {
    throw new Error(
      "LiveKit server credentials are not configured. Set LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET."
    );
  }
  await ensureLiveKitRoom(input.roomName, MAX_CLASSROOM_PARTICIPANTS);
  const canPublishSources = input.isHost ? [TrackSource.CAMERA, TrackSource.MICROPHONE, TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO] : [
    ...!input.audioOnly && input.canPublishCamera ? [TrackSource.CAMERA] : [],
    ...input.canPublishAudio ? [TrackSource.MICROPHONE] : []
  ];
  const grant = {
    roomJoin: true,
    room: input.roomName,
    canSubscribe: true,
    canPublish: true,
    canPublishData: true,
    canPublishSources,
    roomAdmin: input.isHost
  };
  const at = new AccessToken(cfg.apiKey, cfg.apiSecret, {
    identity: input.participantIdentity,
    name: input.participantName,
    ttl: "2h",
    metadata: JSON.stringify({
      userId: input.participantIdentity,
      role: input.role,
      isHost: input.isHost,
      joinMode: input.audioOnly ? "audio_only" : "video",
      audioOnly: input.audioOnly
    })
  });
  at.addGrant(grant);
  const token = await at.toJwt();
  return {
    token,
    wsUrl: cfg.wsUrl
  };
}
async function setLiveKitParticipantPermissions(roomName, participantIdentity, options) {
  const client = createRoomService();
  if (!client) return;
  try {
    const participants = await client.listParticipants(roomName);
    const target = participants.find((p) => p.identity === participantIdentity);
    if (!target) return;
    for (const track of target.tracks || []) {
      if (!options.allowAudio && track.source === TrackSource.MICROPHONE && track.sid) {
        await client.mutePublishedTrack(roomName, participantIdentity, track.sid, true);
      }
      if (!options.allowCamera && track.source === TrackSource.CAMERA && track.sid) {
        await client.mutePublishedTrack(roomName, participantIdentity, track.sid, true);
      }
    }
    const sources = [];
    if (options.allowCamera) sources.push(TrackSource.CAMERA);
    if (options.allowAudio) sources.push(TrackSource.MICROPHONE);
    await client.updateParticipant(roomName, participantIdentity, {
      permission: {
        canSubscribe: true,
        canPublish: true,
        canPublishData: true,
        canPublishSources: sources
      }
    });
  } catch (err) {
    console.warn("[BHG-LIVEKIT] Participant permission update warning:", err instanceof Error ? err.message : err);
  }
}
async function muteAllStudentsInLiveKit(roomName, exemptIdentities, cameraBlockedIdentities = /* @__PURE__ */ new Set()) {
  const client = createRoomService();
  if (!client) return 0;
  let affected = 0;
  try {
    const participants = await client.listParticipants(roomName);
    for (const p of participants) {
      if (exemptIdentities.has(p.identity)) continue;
      let isHostMeta = false;
      try {
        const meta = p.metadata ? JSON.parse(p.metadata) : {};
        isHostMeta = Boolean(meta.isHost);
      } catch {
        isHostMeta = false;
      }
      if (isHostMeta) continue;
      for (const track of p.tracks || []) {
        if (track.source === TrackSource.MICROPHONE && track.sid && !track.muted) {
          await client.mutePublishedTrack(roomName, p.identity, track.sid, true);
        }
      }
      const allowCamera = !cameraBlockedIdentities.has(p.identity);
      await client.updateParticipant(roomName, p.identity, {
        permission: {
          canSubscribe: true,
          canPublish: true,
          canPublishData: true,
          canPublishSources: allowCamera ? [TrackSource.CAMERA] : []
        }
      });
      affected += 1;
    }
  } catch (err) {
    console.warn("[BHG-LIVEKIT] Mute all warning:", err instanceof Error ? err.message : err);
  }
  return affected;
}
async function removeLiveKitParticipant(roomName, participantIdentity) {
  const client = createRoomService();
  if (!client) return;
  try {
    await client.removeParticipant(roomName, participantIdentity);
  } catch (err) {
    console.warn("[BHG-LIVEKIT] Remove participant warning:", err instanceof Error ? err.message : err);
  }
}
async function closeLiveKitRoom(roomName) {
  const client = createRoomService();
  if (!client) return;
  try {
    await client.deleteRoom(roomName);
  } catch (err) {
    console.warn("[BHG-LIVEKIT] Delete room warning:", err instanceof Error ? err.message : err);
  }
}
async function listLiveKitParticipantsSafe(roomName) {
  const client = createRoomService();
  if (!client) return [];
  try {
    const participants = await client.listParticipants(roomName);
    return participants.map((p) => ({
      identity: p.identity,
      name: p.name,
      joinedAt: Number(p.joinedAt || 0),
      state: Number(p.state || 0),
      metadata: p.metadata || ""
    }));
  } catch {
    return [];
  }
}

// src/server/signaling.ts
import { WebSocket, WebSocketServer } from "ws";
var MAX_SIGNAL_PAYLOAD_BYTES = 128 * 1024;
var rooms = /* @__PURE__ */ new Map();
function getIceServers() {
  const servers = [
    {
      urls: [
        "stun:stun.l.google.com:19302",
        "stun:stun1.l.google.com:19302",
        "stun:stun2.l.google.com:19302"
      ]
    }
  ];
  const turnUrl = (process.env.TURN_URL || "").trim();
  const turnUsername = (process.env.TURN_USERNAME || "").trim();
  const turnCredential = (process.env.TURN_CREDENTIAL || "").trim();
  if (turnUrl && /^(turns?:)/i.test(turnUrl)) {
    servers.push({
      urls: turnUrl,
      ...turnUsername ? { username: turnUsername } : {},
      ...turnCredential ? { credential: turnCredential } : {}
    });
  }
  return servers;
}
function toPeerInfo(peer) {
  return {
    userId: peer.userId,
    name: peer.name,
    role: peer.role,
    isHost: peer.isHost,
    joinMode: peer.joinMode,
    isMicOn: peer.isMicOn,
    isCamOn: peer.isCamOn,
    isScreenSharing: peer.isScreenSharing,
    joinedAt: peer.joinedAt
  };
}
function sendJson(ws, payload) {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
    }
  }
}
function broadcastClassroomEvent(classroomId, payload, excludeUserId) {
  const roomPeers = rooms.get(classroomId);
  if (!roomPeers) return;
  for (const [uid, peer] of roomPeers.entries()) {
    if (excludeUserId && uid === excludeUserId) continue;
    sendJson(peer.ws, payload);
  }
}
function disconnectClassroomPeer(classroomId, targetUserId, reason) {
  const roomPeers = rooms.get(classroomId);
  const peer = roomPeers?.get(targetUserId);
  if (!peer) return;
  sendJson(peer.ws, { type: "peer:removed", reason });
  try {
    peer.ws.close(4008, reason.slice(0, 120));
  } catch {
  }
  roomPeers?.delete(targetUserId);
  broadcastClassroomEvent(classroomId, { type: "peer:left", userId: targetUserId });
  if (roomPeers && roomPeers.size === 0) {
    rooms.delete(classroomId);
  }
}
function closeSignalingRoom(classroomId) {
  const roomPeers = rooms.get(classroomId);
  if (!roomPeers) return;
  for (const peer of roomPeers.values()) {
    sendJson(peer.ws, { type: "classroom:ended", classroomId });
    try {
      peer.ws.close(1e3, "Classroom ended");
    } catch {
    }
  }
  rooms.delete(classroomId);
}
function getLiveSignalingParticipants(classroomId) {
  const roomPeers = rooms.get(classroomId);
  if (!roomPeers) return [];
  return Array.from(roomPeers.values()).map(toPeerInfo);
}
function attachClassroomSignaling(server, deps) {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_SIGNAL_PAYLOAD_BYTES
  });
  server.on("upgrade", (req, socket, head) => {
    try {
      const url = new URL(req.url || "/", "http://localhost");
      if (url.pathname !== "/ws/classroom") {
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit("connection", ws, req);
      });
    } catch {
      socket.destroy();
    }
  });
  const heartbeat = setInterval(() => {
    for (const [classroomId, roomPeers] of rooms.entries()) {
      for (const [uid, peer] of roomPeers.entries()) {
        if (!peer.isAlive) {
          try {
            peer.ws.terminate();
          } catch {
          }
          roomPeers.delete(uid);
          broadcastClassroomEvent(classroomId, { type: "peer:left", userId: uid });
          continue;
        }
        peer.isAlive = false;
        try {
          peer.ws.ping();
        } catch {
        }
      }
      if (roomPeers.size === 0) {
        rooms.delete(classroomId);
      }
    }
  }, 25e3);
  wss.on("close", () => {
    clearInterval(heartbeat);
  });
  wss.on("connection", (ws, req) => {
    const url = new URL(req.url || "/", "http://localhost");
    const token = (url.searchParams.get("token") || "").trim();
    const classroomId = (url.searchParams.get("room") || "").trim();
    const rawMode = url.searchParams.get("mode");
    const joinMode = rawMode === "audio_only" ? "audio_only" : "video";
    const session = verifySessionToken(token);
    if (!session) {
      ws.close(4001, "Authentication required");
      return;
    }
    if (!classroomId) {
      ws.close(4002, "Classroom ID required");
      return;
    }
    const db = getDb();
    const classroom = db.virtualClassrooms.find((c) => c.id === classroomId);
    if (!classroom) {
      ws.close(4004, "Classroom not found");
      return;
    }
    if (classroom.status === "ended") {
      ws.close(4009, "Classroom lesson has ended");
      return;
    }
    const access = deps.canUserAccessClassroom(db, classroom, session);
    if (!access.allowed) {
      ws.close(4003, (access.reason || "Access denied").slice(0, 120));
      return;
    }
    let roomPeers = rooms.get(classroomId);
    if (!roomPeers) {
      roomPeers = /* @__PURE__ */ new Map();
      rooms.set(classroomId, roomPeers);
    }
    const existing = roomPeers.get(session.userId);
    if (existing && existing.ws !== ws) {
      try {
        existing.ws.close(4e3, "Replaced by new classroom session");
      } catch {
      }
    }
    const peer = {
      ws,
      classroomId,
      userId: session.userId,
      name: session.name,
      role: session.role,
      isHost: access.isHost,
      joinMode,
      isMicOn: false,
      isCamOn: false,
      isScreenSharing: false,
      joinedAt: Date.now(),
      isAlive: true
    };
    roomPeers.set(session.userId, peer);
    sendJson(ws, {
      type: "room:init",
      selfUserId: session.userId,
      isHost: access.isHost,
      iceServers: getIceServers(),
      classroom,
      peers: Array.from(roomPeers.values()).filter((p) => p.userId !== session.userId).map(toPeerInfo)
    });
    broadcastClassroomEvent(
      classroomId,
      {
        type: "peer:joined",
        peer: toPeerInfo(peer)
      },
      session.userId
    );
    ws.on("pong", () => {
      peer.isAlive = true;
    });
    ws.on("message", (raw) => {
      peer.isAlive = true;
      let msg;
      try {
        const str = typeof raw === "string" ? raw : raw.toString("utf-8");
        msg = JSON.parse(str);
      } catch {
        return;
      }
      const type = typeof msg.type === "string" ? msg.type : "";
      const activeRoom = rooms.get(classroomId);
      if (!activeRoom) return;
      if (type === "webrtc:offer" || type === "webrtc:answer" || type === "webrtc:ice") {
        const targetUserId = typeof msg.targetUserId === "string" ? msg.targetUserId : "";
        if (!targetUserId || targetUserId === session.userId) return;
        const targetPeer = activeRoom.get(targetUserId);
        if (!targetPeer) return;
        sendJson(targetPeer.ws, {
          type,
          fromUserId: session.userId,
          payload: msg.payload
        });
        return;
      }
      if (type === "peer:state") {
        if (typeof msg.isMicOn === "boolean") peer.isMicOn = msg.isMicOn;
        if (typeof msg.isCamOn === "boolean") peer.isCamOn = msg.isCamOn;
        if (typeof msg.isScreenSharing === "boolean") peer.isScreenSharing = msg.isScreenSharing;
        if (msg.joinMode === "video" || msg.joinMode === "audio_only") peer.joinMode = msg.joinMode;
        broadcastClassroomEvent(
          classroomId,
          {
            type: "peer:state",
            peer: toPeerInfo(peer)
          },
          session.userId
        );
        return;
      }
      if (type === "whiteboard:sync" && access.isHost) {
        if (typeof msg.dataUrl === "string" && msg.dataUrl.startsWith("data:image/png;base64,")) {
          broadcastClassroomEvent(
            classroomId,
            {
              type: "whiteboard:sync",
              fromUserId: session.userId,
              dataUrl: msg.dataUrl
            },
            session.userId
          );
        }
        return;
      }
      if (type === "ping") {
        sendJson(ws, { type: "pong" });
      }
    });
    ws.on("close", () => {
      const currentRoom = rooms.get(classroomId);
      if (!currentRoom) return;
      if (currentRoom.get(session.userId)?.ws === ws) {
        currentRoom.delete(session.userId);
        broadcastClassroomEvent(classroomId, {
          type: "peer:left",
          userId: session.userId
        });
      }
      if (currentRoom.size === 0) {
        rooms.delete(classroomId);
      }
    });
  });
  return wss;
}

// src/server/signalingStore.ts
var ROOM_TTL_SECONDS = 7200;
var STALE_PEER_MS = 28e3;
var MAX_ROOM_EVENTS = 250;
var MAX_WHITEBOARD_DATA_URL_BYTES = 15e5;
var localRooms = /* @__PURE__ */ new Map();
var roomLocks = /* @__PURE__ */ new Map();
function roomKvKey(classroomId) {
  return `bhg:sig:room:${classroomId}`;
}
function createEmptyRoomState() {
  return {
    nextSeq: 1,
    peers: {},
    events: []
  };
}
function withRoomLock(classroomId, task) {
  const previous = roomLocks.get(classroomId) || Promise.resolve();
  const next = previous.catch(() => {
  }).then(task);
  roomLocks.set(classroomId, next);
  next.finally(() => {
    if (roomLocks.get(classroomId) === next) {
      roomLocks.delete(classroomId);
    }
  });
  return next;
}
async function loadRoomState(classroomId) {
  const kv = getRemoteKvConfig();
  if (kv.configured) {
    const res = await runRemoteKvCommand(["GET", roomKvKey(classroomId)], 5e3);
    if (res.ok && typeof res.result === "string" && res.result.length > 0) {
      try {
        const parsed = JSON.parse(res.result);
        if (parsed && typeof parsed === "object" && typeof parsed.nextSeq === "number") {
          return {
            nextSeq: Math.max(1, parsed.nextSeq),
            peers: parsed.peers && typeof parsed.peers === "object" ? parsed.peers : {},
            events: Array.isArray(parsed.events) ? parsed.events : []
          };
        }
      } catch {
      }
    }
    return createEmptyRoomState();
  }
  let existing = localRooms.get(classroomId);
  if (!existing) {
    existing = createEmptyRoomState();
    localRooms.set(classroomId, existing);
  }
  return existing;
}
async function persistRoomState(classroomId, state) {
  if (state.events.length > MAX_ROOM_EVENTS) {
    state.events = state.events.slice(-MAX_ROOM_EVENTS);
  }
  const kv = getRemoteKvConfig();
  if (kv.configured) {
    await runRemoteKvCommand(["SET", roomKvKey(classroomId), JSON.stringify(state), "EX", ROOM_TTL_SECONDS], 5e3);
    return;
  }
  localRooms.set(classroomId, state);
}
function appendEvent(state, payload, options) {
  const seq = state.nextSeq;
  state.nextSeq += 1;
  state.events.push({
    seq,
    at: Date.now(),
    targetUserId: options?.targetUserId,
    excludeUserId: options?.excludeUserId,
    payload
  });
  if (state.events.length > MAX_ROOM_EVENTS) {
    state.events = state.events.slice(-MAX_ROOM_EVENTS);
  }
  return seq;
}
function pruneStalePeers(state, nowMs) {
  let prunedAny = false;
  for (const [uid, peer] of Object.entries(state.peers)) {
    if (nowMs - peer.lastSeenAt > STALE_PEER_MS) {
      delete state.peers[uid];
      appendEvent(state, { type: "peer:left", userId: uid }, { excludeUserId: uid });
      prunedAny = true;
    }
  }
  return prunedAny;
}
function serializePeer(peer) {
  return {
    userId: peer.userId,
    name: peer.name,
    role: peer.role,
    isHost: peer.isHost,
    joinMode: peer.joinMode,
    isMicOn: peer.isMicOn,
    isCamOn: peer.isCamOn,
    isScreenSharing: peer.isScreenSharing,
    joinedAt: peer.joinedAt
  };
}
async function joinHttpSignalRoom(classroomId, peerInput, classroomSnapshot, iceServers) {
  return withRoomLock(classroomId, async () => {
    const now = Date.now();
    const state = await loadRoomState(classroomId);
    pruneStalePeers(state, now);
    const existing = state.peers[peerInput.userId];
    const peer = {
      ...peerInput,
      joinedAt: existing?.joinedAt || now,
      lastSeenAt: now
    };
    state.peers[peer.userId] = peer;
    appendEvent(
      state,
      {
        type: "peer:joined",
        peer: serializePeer(peer)
      },
      { excludeUserId: peer.userId }
    );
    const otherPeers = Object.values(state.peers).filter((p) => p.userId !== peer.userId).map(serializePeer);
    const cursor = state.nextSeq - 1;
    await persistRoomState(classroomId, state);
    return {
      cursor,
      roomInit: {
        type: "room:init",
        selfId: peer.userId,
        isHost: peer.isHost,
        peers: otherPeers,
        iceServers,
        classroom: classroomSnapshot
      }
    };
  });
}
async function sendHttpSignal(classroomId, senderUserId, senderIsHost, msg) {
  const type = typeof msg.type === "string" ? msg.type : "";
  if (!type) {
    return { ok: false, status: 400, error: "Missing signal message type." };
  }
  return withRoomLock(classroomId, async () => {
    const now = Date.now();
    const state = await loadRoomState(classroomId);
    const senderPeer = state.peers[senderUserId];
    if (senderPeer) {
      senderPeer.lastSeenAt = now;
    }
    if (type === "webrtc:offer" || type === "webrtc:answer" || type === "webrtc:ice") {
      const targetUserId = typeof msg.targetUserId === "string" ? msg.targetUserId.trim() : "";
      if (!targetUserId) {
        return { ok: false, status: 400, error: "targetUserId is required for WebRTC signaling." };
      }
      appendEvent(
        state,
        {
          type,
          fromUserId: senderUserId,
          payload: msg.payload
        },
        { targetUserId }
      );
      await persistRoomState(classroomId, state);
      return { ok: true };
    }
    if (type === "peer:state") {
      if (senderPeer) {
        if (typeof msg.isMicOn === "boolean") senderPeer.isMicOn = msg.isMicOn;
        if (typeof msg.isCamOn === "boolean") senderPeer.isCamOn = msg.isCamOn;
        if (typeof msg.isScreenSharing === "boolean") senderPeer.isScreenSharing = msg.isScreenSharing;
        if (msg.joinMode === "audio_only" || msg.joinMode === "video") senderPeer.joinMode = msg.joinMode;
        appendEvent(
          state,
          {
            type: "peer:state",
            peer: serializePeer(senderPeer)
          },
          { excludeUserId: senderUserId }
        );
        await persistRoomState(classroomId, state);
      }
      return { ok: true };
    }
    if (type === "whiteboard:sync") {
      if (!senderIsHost) {
        return { ok: false, status: 403, error: "Only the classroom host can broadcast whiteboard updates." };
      }
      if (typeof msg.dataUrl !== "string" || msg.dataUrl.length > MAX_WHITEBOARD_DATA_URL_BYTES) {
        return { ok: false, status: 400, error: "Invalid or oversized whiteboard snapshot." };
      }
      appendEvent(
        state,
        {
          type: "whiteboard:sync",
          fromUserId: senderUserId,
          dataUrl: msg.dataUrl
        },
        { excludeUserId: senderUserId }
      );
      await persistRoomState(classroomId, state);
      return { ok: true };
    }
    return { ok: false, status: 400, error: `Unsupported signaling event type: ${type}` };
  });
}
async function pollHttpSignals(classroomId, userId, sinceSeq) {
  return withRoomLock(classroomId, async () => {
    const now = Date.now();
    const state = await loadRoomState(classroomId);
    const pruned = pruneStalePeers(state, now);
    let touched = pruned;
    if (state.peers[userId]) {
      state.peers[userId].lastSeenAt = now;
      touched = true;
    }
    const safeSince = Number.isFinite(sinceSeq) && sinceSeq >= 0 ? sinceSeq : 0;
    const events = state.events.filter((ev) => {
      if (ev.seq <= safeSince) return false;
      if (ev.targetUserId && ev.targetUserId !== userId) return false;
      if (ev.excludeUserId && ev.excludeUserId === userId) return false;
      return true;
    }).map((ev) => ev.payload);
    const cursor = state.nextSeq - 1;
    if (touched) {
      await persistRoomState(classroomId, state);
    }
    return {
      cursor,
      events,
      peerCount: Object.keys(state.peers).length
    };
  });
}
async function leaveHttpSignalRoom(classroomId, userId) {
  await withRoomLock(classroomId, async () => {
    const state = await loadRoomState(classroomId);
    if (state.peers[userId]) {
      delete state.peers[userId];
      appendEvent(state, { type: "peer:left", userId }, { excludeUserId: userId });
      await persistRoomState(classroomId, state);
    }
  });
}
async function publishHttpSignalEvent(classroomId, payload, options) {
  await withRoomLock(classroomId, async () => {
    const state = await loadRoomState(classroomId);
    const hasPeers = Object.keys(state.peers).length > 0;
    const isImportant = payload.type === "classroom:ended" || payload.type === "peer:removed" || payload.type === "moderation:applied" || payload.type === "chat:new" || payload.type === "classroom:updated";
    if (!hasPeers && !isImportant) {
      return;
    }
    appendEvent(state, payload, options);
    await persistRoomState(classroomId, state);
  });
}
async function removeHttpSignalPeer(classroomId, targetUserId, reason) {
  await withRoomLock(classroomId, async () => {
    const state = await loadRoomState(classroomId);
    appendEvent(state, { type: "peer:removed", reason }, { targetUserId });
    if (state.peers[targetUserId]) {
      delete state.peers[targetUserId];
      appendEvent(state, { type: "peer:left", userId: targetUserId }, { excludeUserId: targetUserId });
    }
    await persistRoomState(classroomId, state);
  });
}
async function closeHttpSignalRoom(classroomId) {
  await withRoomLock(classroomId, async () => {
    const state = await loadRoomState(classroomId);
    appendEvent(state, { type: "classroom:ended" });
    state.peers = {};
    await persistRoomState(classroomId, state);
  });
}
async function getHttpSignalPeers(classroomId) {
  const now = Date.now();
  const state = await loadRoomState(classroomId);
  return Object.values(state.peers).filter((p) => now - p.lastSeenAt <= STALE_PEER_MS);
}

// src/lib/packages.ts
var TUITION_PACKAGES = [
  {
    id: "core-only",
    name: "Core Subjects Only",
    shortLabel: "Core Only",
    electivesCount: 0,
    priceGhs: 400,
    billingCycle: "per month",
    summary: "Core academic tuition (Mathematics, English Language, Integrated Science & Core Foundations).",
    includesCore: true
  },
  {
    id: "core-plus-1",
    name: "Core Subject + 1 Elective",
    shortLabel: "Core + 1 Elective",
    electivesCount: 1,
    priceGhs: 500,
    billingCycle: "per month",
    summary: "Full Core subject tuition paired with 1 elective subject of your choice.",
    includesCore: true
  },
  {
    id: "core-plus-2",
    name: "Core Subject + 2 Electives",
    shortLabel: "Core + 2 Electives",
    electivesCount: 2,
    priceGhs: 550,
    billingCycle: "per month",
    summary: "Full Core subject tuition paired with any 2 elective subjects.",
    includesCore: true
  },
  {
    id: "core-plus-3",
    name: "Core Subject + 3 Electives",
    shortLabel: "Core + 3 Electives",
    electivesCount: 3,
    priceGhs: 600,
    billingCycle: "per month",
    summary: "Full Core subject tuition paired with any 3 elective subjects.",
    includesCore: true
  },
  {
    id: "core-plus-4",
    name: "Core Subject + 4 Electives",
    shortLabel: "Core + 4 Electives",
    electivesCount: 4,
    priceGhs: 650,
    billingCycle: "per month",
    summary: "Full Core subject tuition paired with any 4 elective subjects.",
    includesCore: true
  },
  {
    id: "core-plus-5",
    name: "All Electives (Core + 5 Electives)",
    shortLabel: "All Electives",
    electivesCount: 5,
    priceGhs: 700,
    billingCycle: "per month",
    summary: "Complete Core subjects and all 5 elective subjects with full live & recorded access.",
    includesCore: true
  }
];
var SHS_PROGRAMMES = ["Science", "Business", "General Arts"];
var TRACK_CURRICULUM = {
  "Upper Primary": {
    label: "Upper Primary (Basic 4\u20136)",
    shortDescription: "Foundational numeracy, literacy, science, and early ICT & creative electives.",
    core: ["Mathematics", "English Language", "Integrated Science", "Our World Our People"],
    electives: [
      "Computing & ICT",
      "Creative Arts & Design",
      "French",
      "Religious & Moral Education (R.M.E)",
      "Ghanaian Language"
    ]
  },
  "JHS / BECE": {
    label: "JHS / BECE Candidates",
    shortDescription: "Complete Junior High School core subjects and BECE electives.",
    core: ["Core Mathematics", "English Language", "Integrated Science", "Social Studies"],
    electives: [
      "Computing & ICT",
      "Career Technology",
      "Religious & Moral Education (R.M.E)",
      "French",
      "Creative Arts & Design",
      "Ghanaian Language"
    ]
  },
  "SHS / WASSCE": {
    label: "SHS / WAEC (WASSCE)",
    shortDescription: "Senior High School core subjects with General Science, Business, and General Arts electives.",
    core: ["English Language", "Core Mathematics", "Social Studies", "General Science"],
    electives: [
      "Elective Mathematics",
      "Physics",
      "Chemistry",
      "Biology",
      "Geography",
      "ICT / Computing",
      "General Agriculture",
      "Financial Accounting",
      "Business Management",
      "Economics",
      "Cost Accounting",
      "Clerical Office Duties",
      "Typewriting",
      "Literature-in-English",
      "Christian Religious Studies (CRS)",
      "Government",
      "History",
      "French",
      "Arabic",
      "Islamic Religious Studies",
      "Ghanaian Languages"
    ],
    shsProgrammes: {
      Science: [
        "Physics",
        "Chemistry",
        "Biology",
        "Elective Mathematics",
        "Geography",
        "ICT / Computing",
        "General Agriculture"
      ],
      Business: [
        "Business Management",
        "Accounting / Financial Accounting",
        "Cost Accounting",
        "Economics",
        "Elective Mathematics",
        "ICT / Computing",
        "Clerical Office Duties",
        "Typewriting"
      ],
      "General Arts": [
        "Geography",
        "Literature-in-English",
        "Christian Religious Studies (CRS)",
        "Government",
        "History",
        "Economics",
        "French",
        "Arabic",
        "Islamic Religious Studies",
        "Ghanaian Languages",
        "Elective Mathematics",
        "ICT / Computing"
      ]
    }
  }
};
var ELECTIVE_SUBJECT_OPTIONS = Array.from(
  /* @__PURE__ */ new Set([
    ...TRACK_CURRICULUM["Upper Primary"].electives,
    ...TRACK_CURRICULUM["JHS / BECE"].electives,
    ...TRACK_CURRICULUM["SHS / WASSCE"].electives
  ])
);
function resolveUserTrack(gradeLevel) {
  const normalized = (gradeLevel || "").toLowerCase();
  if (normalized.includes("upper primary") || normalized.includes("basic")) {
    return "Upper Primary";
  }
  if (normalized.includes("shs") || normalized.includes("wassce") || normalized.includes("waec")) {
    return "SHS / WASSCE";
  }
  return "JHS / BECE";
}
function getElectivesForTrack(track, programme) {
  if (track === "SHS / WASSCE") {
    const programmes = TRACK_CURRICULUM["SHS / WASSCE"].shsProgrammes;
    if (programme && programme !== "All" && programmes[programme]) {
      return programmes[programme];
    }
    return Array.from(
      /* @__PURE__ */ new Set([...programmes.Science, ...programmes.Business, ...programmes["General Arts"]])
    );
  }
  return TRACK_CURRICULUM[track].electives;
}
function getCourseCategory(course) {
  if (course.category === "core" || course.category === "elective") {
    return course.category;
  }
  const text = `${course.id} ${course.subject} ${course.title}`.toLowerCase();
  if (text.includes("elective") || text.includes("computing") || text.includes("ict") || text.includes("accounting") || text.includes("business") || text.includes("economics") || text.includes("literature") || text.includes("geography") || text.includes("government") || text.includes("career") || text.includes("creative") || text.includes("french") || text.includes("physics") || text.includes("chemistry") || text.includes("biology")) {
    return "elective";
  }
  return "core";
}
function getPackageById(id) {
  return TUITION_PACKAGES.find((p) => p.id === id);
}

// src/lib/curriculumCatalog.ts
var UPPER_PRIMARY_SUBJECTS = [
  { name: "English Language", defaultCourseId: "upper-primary-foundations" },
  { name: "Mathematics", defaultCourseId: "upper-primary-foundations" },
  { name: "Science", defaultCourseId: "upper-primary-science-owop" },
  { name: "Ghanaian Language", defaultCourseId: "upper-primary-creative-french" },
  { name: "History", defaultCourseId: "upper-primary-science-owop" },
  { name: "Creative Arts", defaultCourseId: "upper-primary-creative-french" },
  { name: "Religious and Moral Education (RME)", defaultCourseId: "upper-primary-creative-french" },
  { name: "Computing", defaultCourseId: "computing-digital-literacy" },
  { name: "Physical Education", defaultCourseId: "upper-primary-foundations" },
  { name: "Our World Our People (OWOP)", defaultCourseId: "upper-primary-science-owop" }
];
var JHS_CORE_SUBJECTS = [
  { name: "English Language", defaultCourseId: "bece-english-mastery" },
  { name: "Mathematics", defaultCourseId: "bece-core-math" },
  { name: "Science", defaultCourseId: "bece-integrated-science" },
  { name: "Social Studies", defaultCourseId: "bece-social-studies" }
];
var JHS_OTHER_SUBJECTS = [
  { name: "French", defaultCourseId: "bece-career-tech-rme" },
  { name: "Ghanaian Language", defaultCourseId: "bece-english-mastery" },
  { name: "Religious and Moral Education (RME)", defaultCourseId: "bece-career-tech-rme" },
  { name: "Computing", defaultCourseId: "bece-computing-ict" },
  { name: "Creative Arts and Design", defaultCourseId: "bece-career-tech-rme" },
  { name: "Career Technology", defaultCourseId: "bece-career-tech-rme" },
  { name: "Physical Education and Health", defaultCourseId: "bece-integrated-science" },
  { name: "Arabic", defaultCourseId: "bece-career-tech-rme" }
];
var WASSCE_CORE_SUBJECTS = [
  { name: "English Language", defaultCourseId: "wassce-core-math-english" },
  { name: "Core Mathematics", defaultCourseId: "wassce-core-math-english" },
  { name: "Social Studies", defaultCourseId: "wassce-core-science-social" },
  { name: "General Science", defaultCourseId: "wassce-core-science-social" }
];
var SHS_GENERAL_SCIENCE_ELECTIVES = [
  { name: "Physics", defaultCourseId: "wassce-science-electives" },
  { name: "Chemistry", defaultCourseId: "wassce-science-electives" },
  { name: "Biology", defaultCourseId: "wassce-science-electives" },
  { name: "Elective Mathematics", defaultCourseId: "wassce-elective-math" },
  { name: "Geography", defaultCourseId: "wassce-science-electives" },
  { name: "ICT / Computing", defaultCourseId: "wassce-science-electives" },
  { name: "General Agriculture", defaultCourseId: "wassce-science-electives" }
];
var SHS_GENERAL_ARTS_ELECTIVES = [
  { name: "Geography", defaultCourseId: "wassce-general-arts-electives" },
  { name: "Literature-in-English", defaultCourseId: "wassce-general-arts-electives" },
  { name: "Christian Religious Studies (CRS)", defaultCourseId: "wassce-general-arts-electives" },
  { name: "Government", defaultCourseId: "wassce-general-arts-electives" },
  { name: "History", defaultCourseId: "wassce-general-arts-electives" },
  { name: "Economics", defaultCourseId: "wassce-general-arts-electives" },
  { name: "French", defaultCourseId: "wassce-general-arts-electives" },
  { name: "Arabic", defaultCourseId: "wassce-general-arts-electives" },
  { name: "Islamic Religious Studies", defaultCourseId: "wassce-general-arts-electives" },
  { name: "Ghanaian Languages", defaultCourseId: "wassce-general-arts-electives" },
  { name: "Elective Mathematics", defaultCourseId: "wassce-elective-math" },
  { name: "ICT / Computing", defaultCourseId: "wassce-general-arts-electives" }
];
var SHS_BUSINESS_ELECTIVES = [
  { name: "Business Management", defaultCourseId: "wassce-business-electives", option: "Both" },
  { name: "Accounting / Financial Accounting", defaultCourseId: "wassce-business-electives", option: "Accounting Option" },
  { name: "Cost Accounting", defaultCourseId: "wassce-business-electives", option: "Accounting Option" },
  { name: "Economics", defaultCourseId: "wassce-business-electives", option: "Both" },
  { name: "Elective Mathematics", defaultCourseId: "wassce-elective-math", option: "Accounting Option" },
  { name: "ICT / Computing", defaultCourseId: "wassce-business-electives", option: "Both" },
  { name: "Clerical Office Duties", defaultCourseId: "wassce-business-electives", option: "Secretarial Option" },
  { name: "Typewriting", defaultCourseId: "wassce-business-electives", option: "Secretarial Option" }
];
var SEEDED_DEFAULT_COURSE_IDS = /* @__PURE__ */ new Set([
  "bece-core-math",
  "bece-integrated-science",
  "bece-english-mastery",
  "computing-digital-literacy",
  "wassce-elective-math",
  "upper-primary-foundations",
  "upper-primary-science-owop",
  "upper-primary-creative-french",
  "bece-social-studies",
  "bece-computing-ict",
  "bece-career-tech-rme",
  "wassce-core-math-english",
  "wassce-core-science-social",
  "wassce-science-electives",
  "wassce-business-electives",
  "wassce-general-arts-electives"
]);
function mapShsProgrammeKeyToCourseProgramme(programme) {
  if (programme === "General Science Programme") return "Science";
  if (programme === "Business Programme") return "Business";
  return "General Arts";
}
function resolveCourseForSubject(courses, level, subjectName, defaultCourseId, programme) {
  const levelCourses = courses.filter((c) => c.level === level);
  const targetLower = subjectName.toLowerCase();
  const exact = levelCourses.find((c) => {
    const cSubj = (c.subjectName || c.subject).toLowerCase();
    const cTitle = c.title.toLowerCase();
    if (programme) {
      const mappedProg = mapShsProgrammeKeyToCourseProgramme(programme);
      if (c.shsProgramme && c.shsProgramme !== mappedProg) return false;
    }
    return cSubj === targetLower || cTitle.includes(targetLower);
  });
  if (exact) return exact;
  const mappedDefault = levelCourses.find((c) => c.id === defaultCourseId);
  if (mappedDefault) return mappedDefault;
  return levelCourses[0];
}
function getOrganizedSubjects(params) {
  const { courses, level, category, programme = "General Science Programme", businessOption = "All Business Subjects" } = params;
  const list = [];
  const seenNames = /* @__PURE__ */ new Set();
  const appendCustomCourses = (filterFn, categoryLabel, programmeLabel) => {
    for (const c of courses) {
      if (c.level !== level) continue;
      if (SEEDED_DEFAULT_COURSE_IDS.has(c.id)) continue;
      if (!filterFn(c)) continue;
      const name = c.subjectName || c.subject || c.title;
      const key = name.toLowerCase();
      if (seenNames.has(key)) continue;
      seenNames.add(key);
      list.push({
        subjectName: name,
        level,
        categoryLabel,
        programmeLabel,
        linkedCourseId: c.id,
        courseTitle: c.title
      });
    }
  };
  if (level === "Upper Primary") {
    for (const item of UPPER_PRIMARY_SUBJECTS) {
      const course = resolveCourseForSubject(courses, level, item.name, item.defaultCourseId);
      if (!course) continue;
      seenNames.add(item.name.toLowerCase());
      list.push({
        subjectName: item.name,
        level,
        categoryLabel: "Upper Primary Subjects",
        linkedCourseId: course.id,
        courseTitle: course.title
      });
    }
    appendCustomCourses(() => true, "Upper Primary Subjects");
    return list;
  }
  if (level === "JHS / BECE") {
    if (category === "jhs_core") {
      for (const item of JHS_CORE_SUBJECTS) {
        const course = resolveCourseForSubject(courses, level, item.name, item.defaultCourseId);
        if (!course) continue;
        seenNames.add(item.name.toLowerCase());
        list.push({
          subjectName: item.name,
          level,
          categoryLabel: "JHS Core Subjects",
          linkedCourseId: course.id,
          courseTitle: course.title
        });
      }
      appendCustomCourses((c) => getCourseCategory(c) === "core", "JHS Core Subjects");
    } else {
      for (const item of JHS_OTHER_SUBJECTS) {
        const course = resolveCourseForSubject(courses, level, item.name, item.defaultCourseId);
        if (!course) continue;
        seenNames.add(item.name.toLowerCase());
        list.push({
          subjectName: item.name,
          level,
          categoryLabel: "JHS Other Subjects",
          linkedCourseId: course.id,
          courseTitle: course.title
        });
      }
      appendCustomCourses((c) => getCourseCategory(c) !== "core", "JHS Other Subjects");
    }
    return list;
  }
  if (category === "shs_core") {
    for (const item of WASSCE_CORE_SUBJECTS) {
      const course = resolveCourseForSubject(courses, level, item.name, item.defaultCourseId);
      if (!course) continue;
      seenNames.add(item.name.toLowerCase());
      list.push({
        subjectName: item.name,
        level,
        categoryLabel: "WASSCE Core Subjects",
        linkedCourseId: course.id,
        courseTitle: course.title
      });
    }
    appendCustomCourses((c) => getCourseCategory(c) === "core", "WASSCE Core Subjects");
    return list;
  }
  const mappedProg = mapShsProgrammeKeyToCourseProgramme(programme);
  if (programme === "General Science Programme") {
    for (const item of SHS_GENERAL_SCIENCE_ELECTIVES) {
      const course = resolveCourseForSubject(courses, level, item.name, item.defaultCourseId, programme);
      if (!course) continue;
      seenNames.add(item.name.toLowerCase());
      list.push({
        subjectName: item.name,
        level,
        categoryLabel: "WASSCE Elective Subjects",
        programmeLabel: programme,
        linkedCourseId: course.id,
        courseTitle: course.title
      });
    }
    appendCustomCourses(
      (c) => getCourseCategory(c) === "elective" && (c.shsProgramme === mappedProg || !c.shsProgramme),
      "WASSCE Elective Subjects",
      programme
    );
    return list;
  }
  if (programme === "General Arts Programme") {
    for (const item of SHS_GENERAL_ARTS_ELECTIVES) {
      const course = resolveCourseForSubject(courses, level, item.name, item.defaultCourseId, programme);
      if (!course) continue;
      seenNames.add(item.name.toLowerCase());
      list.push({
        subjectName: item.name,
        level,
        categoryLabel: "WASSCE Elective Subjects",
        programmeLabel: programme,
        linkedCourseId: course.id,
        courseTitle: course.title
      });
    }
    appendCustomCourses(
      (c) => getCourseCategory(c) === "elective" && c.shsProgramme === mappedProg,
      "WASSCE Elective Subjects",
      programme
    );
    return list;
  }
  for (const item of SHS_BUSINESS_ELECTIVES) {
    if (businessOption !== "All Business Subjects" && item.option !== "Both" && item.option !== businessOption) {
      continue;
    }
    const course = resolveCourseForSubject(courses, level, item.name, item.defaultCourseId, programme);
    if (!course) continue;
    seenNames.add(item.name.toLowerCase());
    list.push({
      subjectName: item.name,
      level,
      categoryLabel: "WASSCE Elective Subjects",
      programmeLabel: programme,
      businessOption: businessOption !== "All Business Subjects" ? businessOption : item.option === "Both" ? "Core Business" : item.option,
      linkedCourseId: course.id,
      courseTitle: course.title
    });
  }
  appendCustomCourses(
    (c) => getCourseCategory(c) === "elective" && c.shsProgramme === mappedProg,
    "WASSCE Elective Subjects",
    programme
  );
  return list;
}
function makeTeacherSubjectKey(item) {
  return `${item.level}::${item.category || ""}::${item.programme || ""}::${item.subjectName.toLowerCase()}`;
}
function getAllCatalogSubjects(courses) {
  const batches = [
    ...getOrganizedSubjects({ courses, level: "Upper Primary", category: "upper_primary_all" }),
    ...getOrganizedSubjects({ courses, level: "JHS / BECE", category: "jhs_core" }),
    ...getOrganizedSubjects({ courses, level: "JHS / BECE", category: "jhs_other" }),
    ...getOrganizedSubjects({ courses, level: "SHS / WASSCE", category: "shs_core" }),
    ...getOrganizedSubjects({
      courses,
      level: "SHS / WASSCE",
      category: "shs_elective",
      programme: "General Science Programme"
    }),
    ...getOrganizedSubjects({
      courses,
      level: "SHS / WASSCE",
      category: "shs_elective",
      programme: "General Arts Programme"
    }),
    ...getOrganizedSubjects({
      courses,
      level: "SHS / WASSCE",
      category: "shs_elective",
      programme: "Business Programme",
      businessOption: "All Business Subjects"
    })
  ];
  const dedup = /* @__PURE__ */ new Map();
  for (const item of batches) {
    const entry = {
      subjectName: item.subjectName,
      level: item.level,
      category: item.categoryLabel,
      programme: item.programmeLabel,
      businessOption: item.businessOption,
      linkedCourseId: item.linkedCourseId
    };
    const key = makeTeacherSubjectKey(entry);
    if (!dedup.has(key)) {
      dedup.set(key, entry);
    }
  }
  return Array.from(dedup.values());
}
var SPECIALIZATION_MATCH_RULES = [
  {
    trigger: /\bmath|mathematics\b/i,
    matchSubject: (s) => s.subjectName.toLowerCase().includes("math")
  },
  {
    trigger: /\b(integrated science|general science|science)\b/i,
    matchSubject: (s) => s.subjectName.toLowerCase() === "science" || s.subjectName.toLowerCase() === "general science" || s.subjectName.toLowerCase() === "physics" || s.subjectName.toLowerCase() === "chemistry" || s.subjectName.toLowerCase() === "biology"
  },
  {
    trigger: /\benglish\b/i,
    matchSubject: (s) => s.subjectName.toLowerCase().includes("english")
  },
  {
    trigger: /\b(computing|ict)\b/i,
    matchSubject: (s) => s.subjectName.toLowerCase().includes("computing") || s.subjectName.toLowerCase().includes("ict")
  },
  {
    trigger: /\bsocial studies\b/i,
    matchSubject: (s) => s.subjectName.toLowerCase() === "social studies"
  },
  {
    trigger: /\b(r\.?m\.?e|religious|ghanaian)\b/i,
    matchSubject: (s) => s.subjectName.toLowerCase().includes("religious") || s.subjectName.toLowerCase().includes("ghanaian")
  },
  {
    trigger: /\bgeneral primary studies\b/i,
    matchSubject: (s) => s.level === "Upper Primary"
  },
  {
    trigger: /\bbusiness|accounting|economics\b/i,
    matchSubject: (s) => s.programme === "Business Programme" || s.subjectName.toLowerCase().includes("accounting") || s.subjectName.toLowerCase().includes("business") || s.subjectName.toLowerCase() === "economics"
  }
];
function resolveTeacherAssignedSubjects(user, courses) {
  if (!user) return [];
  const allCatalog = getAllCatalogSubjects(courses);
  if (Array.isArray(user.assignedSubjects) && user.assignedSubjects.length > 0) {
    const courseIds = new Set(courses.map((c) => c.id));
    return user.assignedSubjects.map((item) => {
      if (courseIds.has(item.linkedCourseId)) return item;
      const fallback = allCatalog.find(
        (cat) => cat.level === item.level && cat.subjectName.toLowerCase() === item.subjectName.toLowerCase()
      );
      return fallback ? { ...item, linkedCourseId: fallback.linkedCourseId } : item;
    });
  }
  const result = /* @__PURE__ */ new Map();
  const specRaw = (user.subjectSpecialization || "").trim();
  if (specRaw) {
    const parts = specRaw.split(/[,;|/]+/).map((p) => p.trim()).filter((p) => p.length >= 2);
    for (const catalogItem of allCatalog) {
      const subjLower = catalogItem.subjectName.toLowerCase();
      let matched = parts.some((part) => {
        const partLower = part.toLowerCase();
        return subjLower === partLower || subjLower.includes(partLower) || partLower.includes(subjLower);
      });
      if (!matched) {
        matched = SPECIALIZATION_MATCH_RULES.some(
          (rule) => rule.trigger.test(specRaw) && rule.matchSubject(catalogItem)
        );
      }
      if (matched) {
        result.set(makeTeacherSubjectKey(catalogItem), catalogItem);
      }
    }
  }
  const teacherLower = user.name.trim().toLowerCase();
  if (teacherLower) {
    for (const c of courses) {
      if (c.instructorName.trim().toLowerCase() === teacherLower) {
        const matchingCatalog = allCatalog.filter((cat) => cat.linkedCourseId === c.id);
        for (const item of matchingCatalog) {
          result.set(makeTeacherSubjectKey(item), item);
        }
      }
    }
  }
  return Array.from(result.values());
}
function isSubjectAssignedToTeacher(user, target, courses) {
  if (!user) return false;
  if (user.role === "admin") return true;
  const assigned = resolveTeacherAssignedSubjects(user, courses);
  if (assigned.length === 0) return false;
  const targetSubj = (target.subjectName || "").trim().toLowerCase();
  return assigned.some((item) => {
    if (targetSubj && item.level === (target.level || item.level)) {
      if (item.subjectName.toLowerCase() === targetSubj) return true;
    }
    if (!targetSubj && item.linkedCourseId === target.courseId) return true;
    if (item.linkedCourseId === target.courseId && targetSubj && (targetSubj.includes(item.subjectName.toLowerCase()) || item.subjectName.toLowerCase().includes(targetSubj))) {
      return true;
    }
    return false;
  });
}

// src/server/classrooms.ts
function registerVirtualClassroomRoutes(app2, deps) {
  const {
    requireAuth: requireAuth2,
    requireVerifiedStaff: requireVerifiedStaff2,
    requireAdmin: requireAdmin2,
    getTeacherAccessRejectionReason: getTeacherAccessRejectionReason2,
    enrichPublicUser,
    parseGhanaDateTime: parseGhanaDateTime2,
    formatGhanaDateTimeLabel: formatGhanaDateTimeLabel2,
    findCoursesForRoutineSlot,
    isServerlessEnvironment: isServerlessEnvironment2
  } = deps;
  function matchTeachersForSubjectAndCourse(users, subjectLabel, instructorNames) {
    const subjLower = subjectLabel.toLowerCase();
    const subjWords = subjLower.split(/[^a-z]+/).filter(
      (w) => w.length >= 4 && !["core", "elective", "studies", "electives", "track", "subjects", "programme"].includes(w)
    );
    const lowerInstructors = new Set(instructorNames.map((n) => n.toLowerCase()));
    return users.filter((u) => {
      if (u.role !== "instructor") return false;
      if ((u.teacherStatus || "Pending Verification") !== "Verified" || u.isSuspended) return false;
      if (lowerInstructors.has(u.name.toLowerCase())) return true;
      if (Array.isArray(u.assignedSubjects) && u.assignedSubjects.length > 0) {
        const assignedMatch = u.assignedSubjects.some((asg) => {
          const asgLower = asg.subjectName.toLowerCase();
          return asgLower === subjLower || subjLower.includes(asgLower) || asgLower.includes(subjLower);
        });
        if (assignedMatch) return true;
      }
      const spec = (u.subjectSpecialization || "").toLowerCase();
      if (!spec) return false;
      if (spec === "general studies") return true;
      if (subjLower.includes(spec) || spec.includes(subjLower)) return true;
      return subjWords.some((w) => spec.includes(w));
    });
  }
  function isUserClassroomHost(db, classroom, session) {
    if (session.role === "admin") return true;
    if (session.role !== "instructor") return false;
    if (getTeacherAccessRejectionReason2(db, session)) return false;
    if (classroom.createdByUserId === session.userId) return true;
    if (classroom.assignedTeacherIds.includes(session.userId)) return true;
    const rawUser = db.users.find((u) => u.id === session.userId);
    if (!rawUser) return false;
    const enriched = enrichPublicUser(rawUser, db.courses);
    return isSubjectAssignedToTeacher(
      enriched,
      { courseId: classroom.courseId, subjectName: classroom.subjectName, level: classroom.level },
      db.courses
    );
  }
  function canUserAccessClassroom(db, classroom, session) {
    if (session.role === "admin") {
      return { allowed: true, isHost: true };
    }
    if (session.role === "instructor") {
      const rejection = getTeacherAccessRejectionReason2(db, session);
      if (rejection) {
        return { allowed: false, isHost: false, reason: rejection };
      }
      if (isUserClassroomHost(db, classroom, session)) {
        return { allowed: true, isHost: true };
      }
      if (classroom.removedParticipantIds.includes(session.userId)) {
        return {
          allowed: false,
          isHost: false,
          reason: "You were removed from this session by the host or administrator."
        };
      }
      const isMeetingInvite = Array.isArray(classroom.invitedUserIds) && classroom.invitedUserIds.includes(session.userId) || (classroom.sessionKind === "meeting" || classroom.sessionKind === "group_call") && classroom.recipientUserIds.includes(session.userId);
      if (isMeetingInvite) {
        return { allowed: true, isHost: false };
      }
      return {
        allowed: false,
        isHost: false,
        reason: "Teachers can only access virtual classrooms for subjects assigned to their profile or meetings they were invited to."
      };
    }
    if (classroom.removedParticipantIds.includes(session.userId)) {
      return {
        allowed: false,
        isHost: false,
        reason: "You were removed from this classroom by the teacher or administrator."
      };
    }
    const user = db.users.find((u) => u.id === session.userId);
    if (!user) {
      return { allowed: false, isHost: false, reason: "Student account not found." };
    }
    if (classroom.admittedStudentIds.includes(user.id) || Array.isArray(classroom.invitedUserIds) && classroom.invitedUserIds.includes(user.id)) {
      return { allowed: true, isHost: false };
    }
    const grantedSet = new Set(Array.isArray(user.grantedCourseIds) ? user.grantedCourseIds : []);
    const enrolledSet = new Set(db.enrollments.filter((e) => e.userId === user.id).map((e) => e.courseId));
    if (classroom.recipientUserIds.includes(user.id)) {
      return { allowed: true, isHost: false };
    }
    if (classroom.courseId && (grantedSet.has(classroom.courseId) || enrolledSet.has(classroom.courseId))) {
      return { allowed: true, isHost: false };
    }
    return {
      allowed: false,
      isHost: false,
      reason: "You must have active enrollment, verified subject access, or a meeting invitation to join this session."
    };
  }
  function resolveClassroomMaterialsDir() {
    const dir = path3.join(resolveWritableDataDir(), "classroom-materials");
    if (!fs3.existsSync(dir)) {
      fs3.mkdirSync(dir, { recursive: true });
    }
    return dir;
  }
  function computeNextWeekdayGhanaDate(dayName, timeStr) {
    const dayIndexMap = {
      Monday: 1,
      Tuesday: 2,
      Wednesday: 3,
      Thursday: 4,
      Friday: 5,
      Saturday: 6
    };
    const now = /* @__PURE__ */ new Date();
    const targetDow = dayIndexMap[dayName] ?? 1;
    const currentDow = now.getUTCDay();
    const deltaDays = (targetDow - currentDow + 7) % 7;
    const match = timeStr.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
    let hours = 16;
    let minutes = 0;
    if (match) {
      hours = Number(match[1]);
      minutes = Number(match[2]);
      const meridiem = match[3]?.toUpperCase();
      if (meridiem === "PM" && hours < 12) hours += 12;
      if (meridiem === "AM" && hours === 12) hours = 0;
    }
    const target = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + deltaDays, hours, minutes, 0)
    );
    if (target.getTime() < now.getTime() - 10 * 60 * 1e3) {
      target.setUTCDate(target.getUTCDate() + 7);
    }
    const yyyy = target.getUTCFullYear();
    const mm = String(target.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(target.getUTCDate()).padStart(2, "0");
    const hh = String(target.getUTCHours()).padStart(2, "0");
    const min = String(target.getUTCMinutes()).padStart(2, "0");
    return {
      date: `${yyyy}-${mm}-${dd}`,
      time: `${hh}:${min}`,
      startIso: target.toISOString()
    };
  }
  function createVirtualClassroomRecord(db, params) {
    const startMs = Date.parse(params.startTimeIso);
    const remindAtMs = startMs - params.reminderLeadMinutes * 6e4;
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const isDueNow = params.reminderLeadMinutes === 0 || remindAtMs <= Date.now();
    const reminderStatus = isDueNow ? "delivered" : "scheduled";
    const effectiveSubject = params.subjectName || params.course.subjectName || params.course.subject;
    const effectiveClass = params.className || params.course.class || params.course.level;
    const scheduledTime = formatGhanaDateTimeLabel2(params.startTimeIso, params.durationMinutes);
    const matchedStudents = db.users.filter((u) => {
      if (u.role !== "student") return false;
      const hasGrant = Array.isArray(u.grantedCourseIds) && u.grantedCourseIds.includes(params.course.id);
      const hasEnroll = db.enrollments.some((e) => e.userId === u.id && e.courseId === params.course.id);
      return hasGrant || hasEnroll;
    });
    const matchedTeachers = matchTeachersForSubjectAndCourse(db.users, effectiveSubject, [
      params.course.instructorName,
      params.createdByName
    ]);
    const teacherIdSet = new Set(params.assignedTeacherIds || []);
    for (const t of matchedTeachers) teacherIdSet.add(t.id);
    if (params.createdByUserId && params.createdByUserId !== "admin") {
      const creator = db.users.find((u) => u.id === params.createdByUserId);
      if (creator?.role === "instructor") teacherIdSet.add(creator.id);
    }
    const recipientSet = /* @__PURE__ */ new Set();
    const emailSet = /* @__PURE__ */ new Set();
    for (const st of matchedStudents) {
      recipientSet.add(st.id);
      emailSet.add(st.email);
    }
    for (const tid of teacherIdSet) {
      recipientSet.add(tid);
      const t = db.users.find((u) => u.id === tid);
      if (t?.email) emailSet.add(t.email);
    }
    const teacherNameSet = /* @__PURE__ */ new Set([params.createdByName]);
    for (const tid of teacherIdSet) {
      const t = db.users.find((u) => u.id === tid);
      if (t?.name) teacherNameSet.add(t.name);
    }
    if (params.course.instructorName) teacherNameSet.add(params.course.instructorName);
    const classroomId = `cls-${Date.now()}-${crypto3.randomBytes(3).toString("hex")}`;
    const roomName = `bhg-${classroomId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
    const joinPath = `/classroom?room=${encodeURIComponent(classroomId)}`;
    const reminderId = `rem-${Date.now()}-${crypto3.randomBytes(3).toString("hex")}`;
    const firstLesson = params.course.modules[0]?.lessons[0];
    const classLabel = effectiveClass ? ` (${effectiveClass})` : "";
    const studentMsg = params.customStudentMsg || `Class Reminder (${scheduledTime}): Join your B.H.G Virtual Classroom for ${effectiveSubject}${classLabel} \u2014 "${params.topic}". Open your portal or click Join Virtual Classroom.`;
    const teacherMsg = params.customTeacherMsg || `Teaching Reminder (${scheduledTime}): Host ${effectiveSubject}${classLabel} \u2014 "${params.topic}" in B.H.G Virtual Classroom.`;
    const classroom = {
      id: classroomId,
      roomName,
      joinPath,
      courseId: params.course.id,
      courseTitle: params.course.title,
      subjectName: effectiveSubject,
      level: params.course.level,
      className: effectiveClass,
      category: params.category || params.course.category,
      programme: params.programme || params.course.programme,
      businessOption: params.businessOption,
      topic: params.topic,
      description: params.description,
      date: params.date,
      time: params.time,
      startTimeIso: params.startTimeIso,
      durationMinutes: params.durationMinutes,
      maxParticipants: MAX_CLASSROOM_PARTICIPANTS,
      status: "scheduled",
      allowAudioOnly: params.allowAudioOnly !== false,
      reminderLeadMinutes: params.reminderLeadMinutes,
      remindAtIso: new Date(remindAtMs).toISOString(),
      reminderStatus,
      deliveredAt: isDueNow ? nowIso : void 0,
      reminderId,
      assignedTeacherIds: Array.from(teacherIdSet),
      teacherNames: Array.from(teacherNameSet),
      studentCount: matchedStudents.length,
      teacherCount: Math.max(1, teacherIdSet.size),
      recipientUserIds: Array.from(recipientSet),
      admittedStudentIds: [],
      mutedParticipantIds: [],
      cameraBlockedParticipantIds: [],
      raisedHandParticipantIds: [],
      removedParticipantIds: [],
      createdByUserId: params.createdByUserId,
      createdByName: params.createdByName,
      createdAt: nowIso,
      updatedAt: nowIso
    };
    if (firstLesson) {
      firstLesson.classroomId = classroomId;
      firstLesson.classroomJoinPath = joinPath;
      firstLesson.classroomScheduledAt = scheduledTime;
    }
    const reminder = {
      id: reminderId,
      classroomId,
      classroomJoinPath: joinPath,
      routineSlotId: params.routineSlotId,
      routineDay: params.routineDay,
      courseId: params.course.id,
      matchedCourseIds: [params.course.id],
      courseTitle: params.course.title,
      subject: effectiveSubject,
      level: params.course.level,
      className: effectiveClass,
      category: classroom.category,
      programme: classroom.programme,
      businessOption: classroom.businessOption,
      lessonId: firstLesson?.id || classroomId,
      lessonTitle: params.topic,
      scheduledTime,
      date: params.date,
      time: params.time,
      startTimeIso: params.startTimeIso,
      durationMinutes: params.durationMinutes,
      reminderLeadMinutes: params.reminderLeadMinutes,
      remindAtIso: classroom.remindAtIso,
      reminderStatus,
      deliveredAt: isDueNow ? nowIso : void 0,
      recipientUserIds: Array.from(recipientSet),
      recipientEmails: Array.from(emailSet),
      teacherNames: classroom.teacherNames,
      studentCount: matchedStudents.length,
      teacherCount: classroom.teacherCount,
      studentReminderMessage: studentMsg,
      teacherReminderMessage: teacherMsg,
      readByUserIds: [],
      createdBy: params.createdByName,
      createdAt: nowIso
    };
    db.virtualClassrooms.push(classroom);
    db.virtualClassrooms.sort((a, b) => new Date(a.startTimeIso).getTime() - new Date(b.startTimeIso).getTime());
    db.reminders.unshift(reminder);
    return { classroom, reminder, matchedStudentsCount: matchedStudents.length };
  }
  async function executeAiClassroomCommand(command, filterCourseId, adminUserId, adminName) {
    if (command.length < 3) {
      return {
        ok: false,
        status: 400,
        error: "Please enter or speak a clear instruction for the AI assistant (at least 3 characters)."
      };
    }
    const db = getDb();
    const scopedCourses = filterCourseId ? db.courses.filter((c) => c.id === filterCourseId) : db.courses;
    if (scopedCourses.length === 0) {
      return { ok: false, status: 404, error: "Selected course was not found." };
    }
    const courseCatalog = scopedCourses.map((c) => ({
      courseId: c.id,
      title: c.title,
      subject: c.subject,
      level: c.level,
      category: c.category || getCourseCategory(c),
      shsProgramme: c.shsProgramme || null,
      instructorName: c.instructorName,
      lessons: c.modules.flatMap(
        (m) => m.lessons.map((l) => ({ lessonId: l.id, title: l.title, type: l.type }))
      )
    }));
    const routineCatalog = db.routineSlots.map((slot) => ({
      routineSlotId: slot.id,
      day: slot.day,
      timeSlot: slot.timeSlot,
      track: slot.track,
      subject: slot.subject,
      title: slot.title,
      instructorName: slot.instructorName
    }));
    try {
      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: JSON.stringify({
          instruction: command,
          weeklyRoutineTimetable: routineCatalog,
          availableCourses: courseCatalog
        }),
        config: {
          systemInstruction: [
            "You are the B.H.G Education Consult AI Academic Operations Assistant in Ghana (Accra).",
            "Your task is to interpret the Administrator command and schedule B.H.G Virtual Classroom sessions along with teacher and student reminders.",
            "RULE 1 (Timetable Matching): If the admin references a day of the week (e.g., Monday, Saturday, all week, tomorrow) or weekly routine/timetable, match exact `routineSlotId` entries from `weeklyRoutineTimetable`.",
            "RULE 2 (Course/Lesson Matching): If the admin mentions a specific subject, level (Upper Primary, JHS / BECE, SHS / WASSCE), or course, pick matching `courseId` and `lessonId` from `availableCourses`.",
            "RULE 3 (Reminder Copy): Write clear, respectful reminder copy separately for Students and Teachers mentioning the day/time, subject, and B.H.G Virtual Classroom participation (video or audio-only mode). Never mention external third-party meeting tools."
          ].join(" "),
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              scheduledTime: { type: Type.STRING },
              studentReminderMessage: { type: Type.STRING },
              teacherReminderMessage: { type: Type.STRING },
              routineSlotIds: {
                type: Type.ARRAY,
                items: { type: Type.STRING }
              },
              targets: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    courseId: { type: Type.STRING },
                    lessonId: { type: Type.STRING }
                  },
                  required: ["courseId", "lessonId"]
                }
              }
            },
            required: ["summary", "scheduledTime", "studentReminderMessage", "teacherReminderMessage"]
          }
        }
      });
      const parsed = JSON.parse(response.text || "{}");
      const matchedRoutineSlots = (Array.isArray(parsed.routineSlotIds) ? parsed.routineSlotIds : []).map((id) => db.routineSlots.find((s) => s.id === id)).filter((s) => Boolean(s));
      const updatedLessons = [];
      const updatedRoutineSlots = [];
      const createdClassrooms = [];
      const createdReminders = [];
      const allNotifiedUserIds = /* @__PURE__ */ new Set();
      for (const slot of matchedRoutineSlots) {
        const matchedCourses = findCoursesForRoutineSlot(db.courses, slot);
        const primaryCourse = matchedCourses[0] || scopedCourses[0];
        if (!primaryCourse) continue;
        const scheduleInfo = computeNextWeekdayGhanaDate(slot.day, slot.timeSlot);
        const { classroom, reminder } = createVirtualClassroomRecord(db, {
          course: primaryCourse,
          subjectName: slot.subject,
          topic: slot.title,
          date: scheduleInfo.date,
          time: scheduleInfo.time,
          startTimeIso: scheduleInfo.startIso,
          durationMinutes: 60,
          reminderLeadMinutes: 0,
          createdByUserId: adminUserId,
          createdByName: adminName,
          routineSlotId: slot.id,
          routineDay: slot.day,
          customStudentMsg: parsed.studentReminderMessage,
          customTeacherMsg: parsed.teacherReminderMessage
        });
        const scheduledTime = `${slot.day}, ${slot.timeSlot}`;
        slot.classroomId = classroom.id;
        slot.classroomJoinPath = classroom.joinPath;
        slot.classroomScheduledAt = scheduledTime;
        updatedRoutineSlots.push(slot);
        createdClassrooms.push(classroom);
        createdReminders.push(reminder);
        for (const uid of classroom.recipientUserIds) allNotifiedUserIds.add(uid);
        updatedLessons.push({
          routineSlotId: slot.id,
          routineDay: slot.day,
          classroomId: classroom.id,
          classroomJoinPath: classroom.joinPath,
          courseId: primaryCourse.id,
          courseTitle: primaryCourse.title,
          subject: slot.subject,
          level: slot.track,
          lessonId: reminder.lessonId,
          lessonTitle: slot.title,
          scheduledAt: scheduledTime
        });
      }
      if (updatedLessons.length === 0) {
        const targets = Array.isArray(parsed.targets) && parsed.targets.length > 0 ? parsed.targets : scopedCourses.slice(0, 1).map((c) => ({
          courseId: c.id,
          lessonId: c.modules[0]?.lessons[0]?.id || ""
        }));
        const defaultStart = new Date(Date.now() + 30 * 60 * 1e3);
        const yyyy = defaultStart.getUTCFullYear();
        const mm = String(defaultStart.getUTCMonth() + 1).padStart(2, "0");
        const dd = String(defaultStart.getUTCDate()).padStart(2, "0");
        const hh = String(defaultStart.getUTCHours()).padStart(2, "0");
        const min = String(defaultStart.getUTCMinutes()).padStart(2, "0");
        for (const t of targets) {
          const course = db.courses.find((c) => c.id === t.courseId);
          if (!course) continue;
          const allCourseLessons = course.modules.flatMap((m) => m.lessons);
          const lesson = allCourseLessons.find((l) => l.id === t.lessonId) || allCourseLessons[0];
          const topic = lesson ? lesson.title : `${course.subject} Live Lesson`;
          const { classroom, reminder } = createVirtualClassroomRecord(db, {
            course,
            subjectName: course.subject,
            topic,
            date: `${yyyy}-${mm}-${dd}`,
            time: `${hh}:${min}`,
            startTimeIso: defaultStart.toISOString(),
            durationMinutes: 60,
            reminderLeadMinutes: 0,
            createdByUserId: adminUserId,
            createdByName: adminName,
            customStudentMsg: parsed.studentReminderMessage,
            customTeacherMsg: parsed.teacherReminderMessage
          });
          createdClassrooms.push(classroom);
          createdReminders.push(reminder);
          for (const uid of classroom.recipientUserIds) allNotifiedUserIds.add(uid);
          updatedLessons.push({
            classroomId: classroom.id,
            classroomJoinPath: classroom.joinPath,
            courseId: course.id,
            courseTitle: course.title,
            subject: course.subject,
            level: course.level,
            lessonId: lesson?.id || classroom.id,
            lessonTitle: topic,
            scheduledAt: parsed.scheduledTime || reminder.scheduledTime
          });
        }
      }
      if (updatedLessons.length === 0) {
        return {
          ok: false,
          status: 400,
          error: "Could not match any timetable slot or course for your instruction. Please specify a day, subject, or level."
        };
      }
      saveDb(db);
      return {
        ok: true,
        status: 201,
        data: {
          summary: parsed.summary || `Scheduled ${createdClassrooms.length} B.H.G Virtual Classroom session(s) and dispatched reminders to teachers and enrolled students.`,
          updatedLessons,
          updatedRoutineSlots,
          classrooms: createdClassrooms,
          reminders: createdReminders,
          recipientsNotified: allNotifiedUserIds.size
        }
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : "AI classroom command failed.";
      const status = message.includes("GEMINI_API_KEY") ? 503 : 502;
      return { ok: false, status, error: message };
    }
  }
  app2.post("/api/admin/ai-classroom-command", requireAdmin2, async (req, res) => {
    const command = sanitizeText(req.body?.command, 800);
    const filterCourseId = sanitizeText(req.body?.courseId, 80);
    const result = await executeAiClassroomCommand(
      command,
      filterCourseId,
      req.authUser.userId,
      req.authUser.name
    );
    if ("error" in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(result.status).json(result.data);
  });
  app2.post("/api/admin/ai-classroom-voice", requireAdmin2, async (req, res) => {
    const audioBase64 = typeof req.body?.audioBase64 === "string" ? req.body.audioBase64.trim() : "";
    const mimeType = sanitizeText(req.body?.mimeType, 80) || "audio/webm";
    const filterCourseId = sanitizeText(req.body?.courseId, 80);
    const autoExecute = req.body?.autoExecute !== false;
    if (!audioBase64 || audioBase64.length < 40) {
      res.status(400).json({ error: "Audio recording is empty. Please hold and speak clearly." });
      return;
    }
    try {
      const ai = getGeminiClient();
      const transcribeResp = await ai.models.generateContent({
        model: "gemini-3.5-transcribe",
        contents: [
          {
            role: "user",
            parts: [
              {
                inlineData: {
                  mimeType: mimeType.split(";")[0],
                  data: audioBase64
                }
              },
              {
                text: "Transcribe this spoken administrator instruction for scheduling B.H.G Virtual Classroom lessons and sending teacher and student reminders in Ghana (e.g. JHS, BECE, SHS, WASSCE, Upper Primary, Mathematics, English, Science). Return only the clean spoken instruction text without quotes."
              }
            ]
          }
        ]
      });
      const transcript = sanitizeText(transcribeResp.text || "", 800);
      if (transcript.length < 3) {
        res.status(400).json({ error: "Could not hear a clear instruction. Please try speaking again." });
        return;
      }
      if (!autoExecute) {
        res.json({ transcript, executed: false });
        return;
      }
      const execResult = await executeAiClassroomCommand(
        transcript,
        filterCourseId,
        req.authUser.userId,
        req.authUser.name
      );
      if ("error" in execResult) {
        res.status(execResult.status).json({ error: execResult.error, transcript });
        return;
      }
      res.status(201).json({
        transcript,
        executed: true,
        ...execResult.data
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Voice transcription failed.";
      const status = message.includes("GEMINI_API_KEY") ? 503 : 502;
      res.status(status).json({ error: message });
    }
  });
  app2.post("/api/admin/ai-classroom-speak", requireAdmin2, async (req, res) => {
    const text = sanitizeText(req.body?.text, 500);
    if (text.length < 2) {
      res.status(400).json({ error: "Text to speak is required." });
      return;
    }
    try {
      const ttsAi = getGeminiTtsClient();
      const ttsResponse = await ttsAi.models.generateContent({
        model: "gemini-3.8-flash-lite-tts",
        contents: [
          {
            role: "user",
            parts: [
              {
                text,
                speechMetadata: {
                  style: "Clear, calm, professional academic administrator assistant"
                }
              }
            ]
          }
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: "Kore" }
            }
          }
        }
      });
      const audioBase64 = ttsResponse.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!audioBase64) {
        res.status(502).json({ error: "Voice synthesis returned empty audio." });
        return;
      }
      res.json({ audioBase64, mimeType: "audio/wav" });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unable to generate spoken summary.";
      const status = message.includes("GEMINI_API_KEY") ? 503 : 502;
      res.status(status).json({ error: message });
    }
  });
  function processDueReminders() {
    const db = getDb();
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    let changed = false;
    for (const rem of db.reminders) {
      if (rem.reminderStatus === "scheduled" && rem.remindAtIso) {
        const remindAtMs = Date.parse(rem.remindAtIso);
        if (Number.isFinite(remindAtMs) && nowMs >= remindAtMs) {
          rem.reminderStatus = "delivered";
          rem.deliveredAt = nowIso;
          changed = true;
          if (rem.classroomId) {
            const cls = db.virtualClassrooms.find((c) => c.id === rem.classroomId);
            if (cls) {
              cls.reminderStatus = "delivered";
              cls.deliveredAt = nowIso;
            }
          }
        }
      }
    }
    if (changed) {
      saveDb(db);
    }
  }
  if (!isServerlessEnvironment2) {
    const reminderTimer = setInterval(() => {
      try {
        processDueReminders();
      } catch {
      }
    }, 15e3);
    reminderTimer.unref();
  }
  app2.get("/api/classrooms/config-status", (_req, res) => {
    res.json({
      status: {
        ...getLiveKitPublicStatus(),
        signalingTransport: isServerlessEnvironment2 ? "http_relay" : "websocket"
      }
    });
  });
  app2.get("/api/classrooms", requireAuth2, (req, res) => {
    processDueReminders();
    const db = getDb();
    const session = req.authUser;
    const sorted = [...db.virtualClassrooms].sort((a, b) => {
      if (a.status === "live" && b.status !== "live") return -1;
      if (b.status === "live" && a.status !== "live") return 1;
      return new Date(a.startTimeIso).getTime() - new Date(b.startTimeIso).getTime();
    });
    if (session.role === "admin") {
      res.json({ classrooms: sorted });
      return;
    }
    const filtered = sorted.filter((cls) => canUserAccessClassroom(db, cls, session).allowed);
    res.json({ classrooms: filtered });
  });
  app2.get("/api/classrooms/:classroomId", requireAuth2, (req, res) => {
    processDueReminders();
    const db = getDb();
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: "Virtual classroom not found." });
      return;
    }
    const access = canUserAccessClassroom(db, classroom, req.authUser);
    if (!access.allowed) {
      res.status(403).json({ error: access.reason || "Access denied to this virtual classroom." });
      return;
    }
    res.json({ classroom, isHost: access.isHost });
  });
  app2.post("/api/classrooms", requireVerifiedStaff2, async (req, res) => {
    const db = getDb();
    const session = req.authUser;
    const courseId = sanitizeText(req.body?.courseId, 80);
    const subjectNameInput = sanitizeText(req.body?.subjectName, 120);
    const classNameInput = sanitizeText(req.body?.className, 80);
    const categoryInput = sanitizeText(req.body?.category, 80);
    const programmeInput = sanitizeText(req.body?.programme, 80);
    const businessOptionInput = sanitizeText(req.body?.businessOption, 80);
    const topic = sanitizeText(req.body?.topic, 200);
    const description = sanitizeText(req.body?.description, 600);
    const date = sanitizeText(req.body?.date, 20);
    const time = sanitizeText(req.body?.time, 20);
    const durationMinutes = Math.max(15, Math.min(240, Number(req.body?.durationMinutes) || 60));
    const leadRaw = Number(req.body?.reminderLeadMinutes);
    const reminderLeadMinutes = leadRaw === 0 || leadRaw === 15 || leadRaw === 30 || leadRaw === 60 ? leadRaw : 15;
    const assignedTeacherIdsInput = Array.isArray(req.body?.assignedTeacherIds) ? req.body.assignedTeacherIds.map((x) => sanitizeText(x, 80)).filter(Boolean) : [];
    const course = db.courses.find((c) => c.id === courseId);
    if (!course) {
      res.status(404).json({ error: "Selected course/subject was not found." });
      return;
    }
    if (topic.length < 3) {
      res.status(400).json({ error: "Please enter a lesson topic (at least 3 characters)." });
      return;
    }
    const startDate = parseGhanaDateTime2(date, time);
    if (!startDate) {
      res.status(400).json({ error: "Please provide a valid Ghana date (YYYY-MM-DD) and time (HH:MM)." });
      return;
    }
    if (session.role === "instructor") {
      const teacherRaw = db.users.find((u) => u.id === session.userId);
      const teacherUser = teacherRaw ? enrichPublicUser(teacherRaw, db.courses) : null;
      const effectiveSubject = subjectNameInput || course.subjectName || course.subject;
      const canTeach = Boolean(teacherUser) && isSubjectAssignedToTeacher(
        teacherUser,
        { courseId: course.id, subjectName: effectiveSubject, level: course.level },
        db.courses
      );
      if (!canTeach) {
        res.status(403).json({
          error: "You can only create virtual classrooms for subjects assigned to your teacher profile."
        });
        return;
      }
    }
    const { classroom, reminder } = createVirtualClassroomRecord(db, {
      course,
      subjectName: subjectNameInput || course.subjectName || course.subject,
      className: classNameInput || course.class || course.level,
      category: categoryInput || course.category,
      programme: programmeInput || course.programme,
      businessOption: businessOptionInput,
      topic,
      description: description || void 0,
      date,
      time,
      startTimeIso: startDate.toISOString(),
      durationMinutes,
      reminderLeadMinutes,
      createdByUserId: session.userId,
      createdByName: session.name,
      assignedTeacherIds: assignedTeacherIdsInput,
      allowAudioOnly: req.body?.allowAudioOnly !== false
    });
    await ensureLiveKitRoom(classroom.roomName, classroom.maxParticipants);
    saveDb(db);
    res.status(201).json({ classroom, reminder });
  });
  app2.patch("/api/classrooms/:classroomId", requireVerifiedStaff2, (req, res) => {
    const db = getDb();
    const session = req.authUser;
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: "Virtual classroom not found." });
      return;
    }
    if (!isUserClassroomHost(db, classroom, session)) {
      res.status(403).json({ error: "You can only edit virtual classrooms for your assigned teaching subjects." });
      return;
    }
    const courseId = sanitizeText(req.body?.courseId, 80) || classroom.courseId;
    const course = db.courses.find((c) => c.id === courseId);
    if (!course) {
      res.status(404).json({ error: "Selected course was not found." });
      return;
    }
    const topic = sanitizeText(req.body?.topic, 200) || classroom.topic;
    const date = sanitizeText(req.body?.date, 20) || classroom.date;
    const time = sanitizeText(req.body?.time, 20) || classroom.time;
    const startDate = parseGhanaDateTime2(date, time);
    if (!startDate) {
      res.status(400).json({ error: "Please provide a valid Ghana date (YYYY-MM-DD) and time (HH:MM)." });
      return;
    }
    const durationMinutes = Math.max(
      15,
      Math.min(240, Number(req.body?.durationMinutes) || classroom.durationMinutes)
    );
    const leadRaw = Number(req.body?.reminderLeadMinutes);
    const reminderLeadMinutes = leadRaw === 0 || leadRaw === 15 || leadRaw === 30 || leadRaw === 60 ? leadRaw : classroom.reminderLeadMinutes;
    const effectiveSubject = sanitizeText(req.body?.subjectName, 120) || course.subjectName || course.subject;
    const effectiveClass = sanitizeText(req.body?.className, 80) || course.class || course.level;
    const startIso = startDate.toISOString();
    const remindAtMs = startDate.getTime() - reminderLeadMinutes * 6e4;
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const isDueNow = reminderLeadMinutes === 0 || remindAtMs <= Date.now();
    classroom.courseId = course.id;
    classroom.courseTitle = course.title;
    classroom.subjectName = effectiveSubject;
    classroom.level = course.level;
    classroom.className = effectiveClass;
    classroom.category = sanitizeText(req.body?.category, 80) || course.category;
    classroom.programme = sanitizeText(req.body?.programme, 80) || course.programme;
    classroom.businessOption = sanitizeText(req.body?.businessOption, 80) || classroom.businessOption;
    classroom.topic = topic;
    if (typeof req.body?.description === "string") {
      classroom.description = sanitizeText(req.body.description, 600);
    }
    classroom.date = date;
    classroom.time = time;
    classroom.startTimeIso = startIso;
    classroom.durationMinutes = durationMinutes;
    if (typeof req.body?.allowAudioOnly === "boolean") {
      classroom.allowAudioOnly = req.body.allowAudioOnly;
    }
    classroom.reminderLeadMinutes = reminderLeadMinutes;
    classroom.remindAtIso = new Date(remindAtMs).toISOString();
    classroom.reminderStatus = isDueNow ? "delivered" : "scheduled";
    classroom.deliveredAt = isDueNow ? nowIso : void 0;
    if (session.role === "admin" && Array.isArray(req.body?.assignedTeacherIds)) {
      const nextIds = req.body.assignedTeacherIds.map((x) => sanitizeText(x, 80)).filter(Boolean);
      classroom.assignedTeacherIds = nextIds;
      classroom.teacherNames = nextIds.map((id) => db.users.find((u) => u.id === id)?.name).filter((n) => Boolean(n));
    }
    classroom.updatedAt = nowIso;
    const scheduledTime = formatGhanaDateTimeLabel2(startIso, durationMinutes);
    const reminder = db.reminders.find((r) => r.id === classroom.reminderId || r.classroomId === classroom.id);
    if (reminder) {
      const classLabel = effectiveClass ? ` (${effectiveClass})` : "";
      reminder.courseId = course.id;
      reminder.courseTitle = course.title;
      reminder.subject = effectiveSubject;
      reminder.level = course.level;
      reminder.className = effectiveClass;
      reminder.lessonTitle = topic;
      reminder.scheduledTime = scheduledTime;
      reminder.date = date;
      reminder.time = time;
      reminder.startTimeIso = startIso;
      reminder.durationMinutes = durationMinutes;
      reminder.reminderLeadMinutes = reminderLeadMinutes;
      reminder.remindAtIso = classroom.remindAtIso;
      reminder.reminderStatus = classroom.reminderStatus;
      reminder.deliveredAt = classroom.deliveredAt;
      reminder.studentReminderMessage = `Updated Schedule (${scheduledTime}): Join your B.H.G Virtual Classroom for ${effectiveSubject}${classLabel} \u2014 "${topic}".`;
      reminder.teacherReminderMessage = `Updated Schedule (${scheduledTime}): Host ${effectiveSubject}${classLabel} \u2014 "${topic}" in B.H.G Virtual Classroom.`;
    }
    db.virtualClassrooms.sort((a, b) => new Date(a.startTimeIso).getTime() - new Date(b.startTimeIso).getTime());
    saveDb(db);
    res.json({ classroom, reminder });
  });
  app2.delete("/api/classrooms/:classroomId", requireVerifiedStaff2, async (req, res) => {
    const db = getDb();
    const index = db.virtualClassrooms.findIndex((c) => c.id === req.params.classroomId);
    if (index === -1) {
      res.status(404).json({ error: "Virtual classroom not found." });
      return;
    }
    const classroom = db.virtualClassrooms[index];
    if (!isUserClassroomHost(db, classroom, req.authUser)) {
      res.status(403).json({ error: "You can only delete virtual classrooms for your assigned teaching subjects." });
      return;
    }
    await closeLiveKitRoom(classroom.roomName);
    db.virtualClassrooms.splice(index, 1);
    db.reminders = db.reminders.filter((r) => r.classroomId !== classroom.id && r.id !== classroom.reminderId);
    db.classroomMessages = db.classroomMessages.filter((m) => m.classroomId !== classroom.id);
    db.classroomAttendance = db.classroomAttendance.filter((a) => a.classroomId !== classroom.id);
    const materialsDir = resolveClassroomMaterialsDir();
    const removedMaterials = db.classroomMaterials.filter((m) => m.classroomId === classroom.id);
    for (const mat of removedMaterials) {
      if (mat.storageFileName) {
        const filePath = path3.resolve(materialsDir, mat.storageFileName);
        if (filePath.startsWith(materialsDir + path3.sep) && fs3.existsSync(filePath)) {
          try {
            fs3.unlinkSync(filePath);
          } catch {
          }
        }
      }
    }
    db.classroomMaterials = db.classroomMaterials.filter((m) => m.classroomId !== classroom.id);
    for (const course of db.courses) {
      for (const mod of course.modules) {
        for (const les of mod.lessons) {
          if (les.classroomId === classroom.id) {
            les.classroomId = void 0;
            les.classroomJoinPath = void 0;
            les.classroomScheduledAt = void 0;
          }
        }
      }
    }
    for (const slot of db.routineSlots) {
      if (slot.classroomId === classroom.id) {
        slot.classroomId = void 0;
        slot.classroomJoinPath = void 0;
        slot.classroomScheduledAt = void 0;
      }
    }
    saveDb(db);
    res.json({ ok: true });
  });
  app2.post("/api/classrooms/:classroomId/start", requireVerifiedStaff2, async (req, res) => {
    const db = getDb();
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: "Virtual classroom not found." });
      return;
    }
    if (!isUserClassroomHost(db, classroom, req.authUser)) {
      res.status(403).json({ error: "Only the assigned teacher or an administrator can start this classroom." });
      return;
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    classroom.status = "live";
    classroom.startedAt = nowIso;
    classroom.endedAt = void 0;
    classroom.updatedAt = nowIso;
    if (classroom.sessionKind === "meeting" || classroom.sessionKind === "group_call") {
      classroom.ringStartedAt = nowIso;
      const responses = { ...classroom.inviteResponses || {} };
      for (const uid of classroom.invitedUserIds || []) {
        if (uid === req.authUser.userId) continue;
        if (responses[uid]?.status !== "accepted") {
          responses[uid] = { status: "ringing", updatedAt: nowIso };
        }
      }
      classroom.inviteResponses = responses;
    }
    await ensureLiveKitRoom(classroom.roomName, classroom.maxParticipants);
    saveDb(db);
    res.json({ classroom });
  });
  app2.post("/api/classrooms/:classroomId/end", requireVerifiedStaff2, async (req, res) => {
    const db = getDb();
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: "Virtual classroom not found." });
      return;
    }
    if (!isUserClassroomHost(db, classroom, req.authUser)) {
      res.status(403).json({ error: "Only the assigned teacher or an administrator can end this classroom." });
      return;
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const nowMs = Date.now();
    classroom.status = "ended";
    classroom.endedAt = nowIso;
    classroom.raisedHandParticipantIds = [];
    classroom.updatedAt = nowIso;
    for (const rec of db.classroomAttendance) {
      if (rec.classroomId === classroom.id && rec.status === "present") {
        rec.status = "left";
        rec.leftAt = nowIso;
        const joinedMs = Date.parse(rec.joinedAt);
        rec.durationSeconds = Number.isFinite(joinedMs) ? Math.max(1, Math.round((nowMs - joinedMs) / 1e3)) : 0;
      }
    }
    await closeLiveKitRoom(classroom.roomName);
    closeSignalingRoom(classroom.id);
    await closeHttpSignalRoom(classroom.id);
    saveDb(db);
    res.json({ classroom });
  });
  app2.post("/api/classrooms/:classroomId/send-reminder", requireVerifiedStaff2, (req, res) => {
    const db = getDb();
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: "Virtual classroom not found." });
      return;
    }
    if (!isUserClassroomHost(db, classroom, req.authUser)) {
      res.status(403).json({ error: "You can only send reminders for your assigned virtual classrooms." });
      return;
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const matchedStudents = db.users.filter((u) => {
      if (u.role !== "student") return false;
      const hasGrant = Array.isArray(u.grantedCourseIds) && u.grantedCourseIds.includes(classroom.courseId);
      const hasEnroll = db.enrollments.some((e) => e.userId === u.id && e.courseId === classroom.courseId);
      return hasGrant || hasEnroll || classroom.admittedStudentIds.includes(u.id);
    });
    const recipientSet = new Set(classroom.recipientUserIds);
    const emailSet = /* @__PURE__ */ new Set();
    for (const st of matchedStudents) {
      recipientSet.add(st.id);
      emailSet.add(st.email);
    }
    for (const tid of classroom.assignedTeacherIds) {
      recipientSet.add(tid);
      const t = db.users.find((u) => u.id === tid);
      if (t?.email) emailSet.add(t.email);
    }
    classroom.recipientUserIds = Array.from(recipientSet);
    classroom.studentCount = matchedStudents.length;
    classroom.reminderStatus = "delivered";
    classroom.deliveredAt = nowIso;
    classroom.updatedAt = nowIso;
    const scheduledTime = formatGhanaDateTimeLabel2(classroom.startTimeIso, classroom.durationMinutes);
    const classLabel = classroom.className ? ` (${classroom.className})` : "";
    let reminder = db.reminders.find((r) => r.id === classroom.reminderId || r.classroomId === classroom.id);
    if (reminder) {
      reminder.classroomJoinPath = classroom.joinPath;
      reminder.reminderStatus = "delivered";
      reminder.deliveredAt = nowIso;
      reminder.recipientUserIds = Array.from(recipientSet);
      reminder.recipientEmails = Array.from(emailSet);
      reminder.studentCount = matchedStudents.length;
      reminder.readByUserIds = [];
      reminder.studentReminderMessage = `Class Reminder (${scheduledTime}): Join your B.H.G Virtual Classroom for ${classroom.subjectName}${classLabel} \u2014 "${classroom.topic}".`;
      reminder.teacherReminderMessage = `Teaching Reminder (${scheduledTime}): Host ${classroom.subjectName}${classLabel} \u2014 "${classroom.topic}" in B.H.G Virtual Classroom.`;
    } else {
      reminder = {
        id: `rem-${Date.now()}-${crypto3.randomBytes(3).toString("hex")}`,
        classroomId: classroom.id,
        classroomJoinPath: classroom.joinPath,
        courseId: classroom.courseId,
        matchedCourseIds: [classroom.courseId],
        courseTitle: classroom.courseTitle,
        subject: classroom.subjectName,
        level: classroom.level,
        className: classroom.className,
        category: classroom.category,
        programme: classroom.programme,
        businessOption: classroom.businessOption,
        lessonId: classroom.id,
        lessonTitle: classroom.topic,
        scheduledTime,
        date: classroom.date,
        time: classroom.time,
        startTimeIso: classroom.startTimeIso,
        durationMinutes: classroom.durationMinutes,
        reminderLeadMinutes: 0,
        remindAtIso: nowIso,
        reminderStatus: "delivered",
        deliveredAt: nowIso,
        recipientUserIds: Array.from(recipientSet),
        recipientEmails: Array.from(emailSet),
        teacherNames: classroom.teacherNames,
        studentCount: matchedStudents.length,
        teacherCount: classroom.teacherCount,
        studentReminderMessage: `Class Reminder (${scheduledTime}): Join your B.H.G Virtual Classroom for ${classroom.subjectName}${classLabel} \u2014 "${classroom.topic}".`,
        teacherReminderMessage: `Teaching Reminder (${scheduledTime}): Host ${classroom.subjectName}${classLabel} \u2014 "${classroom.topic}" in B.H.G Virtual Classroom.`,
        readByUserIds: [],
        createdBy: req.authUser.name,
        createdAt: nowIso
      };
      classroom.reminderId = reminder.id;
      db.reminders.unshift(reminder);
    }
    saveDb(db);
    res.json({ classroom, reminder, studentsNotified: matchedStudents.length });
  });
  app2.post("/api/classrooms/:classroomId/token", requireAuth2, async (req, res) => {
    const db = getDb();
    const session = req.authUser;
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: "Virtual classroom not found." });
      return;
    }
    const access = canUserAccessClassroom(db, classroom, session);
    if (!access.allowed) {
      res.status(403).json({ error: access.reason || "Access denied to this virtual classroom." });
      return;
    }
    if (classroom.status === "ended") {
      res.status(400).json({ error: "This lesson has already ended." });
      return;
    }
    const modeRaw = sanitizeText(req.body?.joinMode, 20);
    const joinMode = modeRaw === "audio_only" ? "audio_only" : "video";
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    if (access.isHost && classroom.status === "scheduled") {
      classroom.status = "live";
      classroom.startedAt = nowIso;
      classroom.updatedAt = nowIso;
    }
    const activeAttendanceCount = db.classroomAttendance.filter(
      (a) => a.classroomId === classroom.id && a.status === "present" && a.userId !== session.userId
    ).length;
    if (!access.isHost && activeAttendanceCount >= classroom.maxParticipants) {
      res.status(403).json({ error: "This classroom has reached its configured participant limit." });
      return;
    }
    let attendanceRecord = db.classroomAttendance.find(
      (a) => a.classroomId === classroom.id && a.userId === session.userId && a.status === "present"
    );
    if (!attendanceRecord) {
      attendanceRecord = {
        id: `att-${Date.now()}-${crypto3.randomBytes(3).toString("hex")}`,
        classroomId: classroom.id,
        userId: session.userId,
        userName: session.name,
        userEmail: session.email,
        userRole: session.role,
        joinMode,
        joinedAt: nowIso,
        status: "present"
      };
      db.classroomAttendance.unshift(attendanceRecord);
    } else {
      attendanceRecord.joinMode = joinMode;
    }
    if (Array.isArray(classroom.invitedUserIds) && classroom.invitedUserIds.includes(session.userId)) {
      classroom.inviteResponses = {
        ...classroom.inviteResponses || {},
        [session.userId]: { status: "accepted", updatedAt: nowIso }
      };
      classroom.updatedAt = nowIso;
      const rsvpPayload = {
        type: "meeting:rsvp",
        classroomId: classroom.id,
        userId: session.userId,
        userName: session.name,
        status: "accepted",
        updatedAt: nowIso
      };
      broadcastClassroomEvent(classroom.id, rsvpPayload);
      void publishHttpSignalEvent(classroom.id, rsvpPayload);
    }
    saveDb(db);
    const lkCfg = getLiveKitConfig();
    const iceServers = getIceServers();
    if (!lkCfg.configured) {
      res.json({
        mode: "builtin_webrtc",
        signalingTransport: isServerlessEnvironment2 ? "http_relay" : "websocket",
        signalingPath: "/ws/classroom",
        httpSignalBasePath: `/api/classrooms/${classroom.id}/signal`,
        roomName: classroom.roomName,
        iceServers,
        classroom,
        attendance: attendanceRecord
      });
      return;
    }
    try {
      const canPublishAudio = access.isHost || !classroom.mutedParticipantIds.includes(session.userId);
      const canPublishCamera = access.isHost || !classroom.cameraBlockedParticipantIds.includes(session.userId);
      const minted = await mintClassroomToken({
        roomName: classroom.roomName,
        participantIdentity: session.userId,
        participantName: session.name,
        role: session.role,
        isHost: access.isHost,
        canPublishAudio,
        canPublishCamera,
        audioOnly: joinMode === "audio_only"
      });
      res.json({
        mode: "livekit",
        token: minted.token,
        wsUrl: minted.wsUrl,
        roomName: classroom.roomName,
        iceServers,
        classroom,
        attendance: attendanceRecord
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unable to mint LiveKit access token.";
      res.status(502).json({ error: msg });
    }
  });
  app2.post("/api/classrooms/:classroomId/leave", requireAuth2, async (req, res) => {
    const db = getDb();
    const session = req.authUser;
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: "Virtual classroom not found." });
      return;
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const nowMs = Date.now();
    const activeRec = db.classroomAttendance.find(
      (a) => a.classroomId === classroom.id && a.userId === session.userId && a.status === "present"
    );
    if (activeRec) {
      activeRec.status = "left";
      activeRec.leftAt = nowIso;
      const joinedMs = Date.parse(activeRec.joinedAt);
      activeRec.durationSeconds = Number.isFinite(joinedMs) ? Math.max(1, Math.round((nowMs - joinedMs) / 1e3)) : 0;
    }
    classroom.raisedHandParticipantIds = classroom.raisedHandParticipantIds.filter((id) => id !== session.userId);
    saveDb(db);
    await leaveHttpSignalRoom(classroom.id, session.userId);
    res.json({ ok: true, attendance: activeRec });
  });
  app2.post("/api/classrooms/:classroomId/signal/join", requireAuth2, async (req, res) => {
    const db = getDb();
    const session = req.authUser;
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: "Virtual classroom not found." });
      return;
    }
    const access = canUserAccessClassroom(db, classroom, session);
    if (!access.allowed) {
      res.status(403).json({ error: access.reason || "Access denied to this virtual classroom." });
      return;
    }
    if (classroom.status === "ended") {
      res.status(400).json({ error: "This lesson has already ended." });
      return;
    }
    const existingPeers = await getHttpSignalPeers(classroom.id);
    const otherCount = existingPeers.filter((p) => p.userId !== session.userId).length;
    if (!access.isHost && otherCount >= classroom.maxParticipants) {
      res.status(403).json({ error: "This classroom has reached its configured participant limit." });
      return;
    }
    const modeRaw = sanitizeText(req.body?.joinMode, 20);
    const joinMode = modeRaw === "audio_only" ? "audio_only" : "video";
    const joined = await joinHttpSignalRoom(
      classroom.id,
      {
        userId: session.userId,
        name: session.name,
        role: session.role,
        isHost: access.isHost,
        joinMode,
        isMicOn: false,
        isCamOn: false,
        isScreenSharing: false
      },
      classroom,
      getIceServers()
    );
    res.json(joined);
  });
  app2.post("/api/classrooms/:classroomId/signal/send", requireAuth2, async (req, res) => {
    const db = getDb();
    const session = req.authUser;
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: "Virtual classroom not found." });
      return;
    }
    const access = canUserAccessClassroom(db, classroom, session);
    if (!access.allowed) {
      res.status(403).json({ error: access.reason || "Access denied to this virtual classroom." });
      return;
    }
    if (classroom.status === "ended") {
      res.status(400).json({ error: "This lesson has already ended." });
      return;
    }
    const payload = req.body && typeof req.body === "object" ? req.body : {};
    const result = await sendHttpSignal(classroom.id, session.userId, access.isHost, payload);
    if ("error" in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true });
  });
  app2.get("/api/classrooms/:classroomId/signal/poll", requireAuth2, async (req, res) => {
    const db = getDb();
    const session = req.authUser;
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: "Virtual classroom not found." });
      return;
    }
    const access = canUserAccessClassroom(db, classroom, session);
    if (!access.allowed) {
      res.status(403).json({ error: access.reason || "Access denied to this virtual classroom." });
      return;
    }
    const sinceSeq = Number(req.query.cursor ?? req.query.since ?? 0);
    const result = await pollHttpSignals(classroom.id, session.userId, Number.isFinite(sinceSeq) ? sinceSeq : 0);
    res.json(result);
  });
  app2.post("/api/classrooms/:classroomId/signal/leave", requireAuth2, async (req, res) => {
    const db = getDb();
    const session = req.authUser;
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: "Virtual classroom not found." });
      return;
    }
    await leaveHttpSignalRoom(classroom.id, session.userId);
    res.json({ ok: true });
  });
  app2.post("/api/classrooms/:classroomId/hand", requireAuth2, async (req, res) => {
    const db = getDb();
    const session = req.authUser;
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: "Virtual classroom not found." });
      return;
    }
    const access = canUserAccessClassroom(db, classroom, session);
    if (!access.allowed) {
      res.status(403).json({ error: access.reason || "Access denied." });
      return;
    }
    const raised = Boolean(req.body?.raised);
    if (raised) {
      if (!classroom.raisedHandParticipantIds.includes(session.userId)) {
        classroom.raisedHandParticipantIds.push(session.userId);
      }
    } else {
      classroom.raisedHandParticipantIds = classroom.raisedHandParticipantIds.filter((id) => id !== session.userId);
    }
    classroom.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    saveDb(db);
    const handEvent = {
      type: "classroom:updated",
      classroom,
      senderId: session.userId
    };
    broadcastClassroomEvent(classroom.id, handEvent);
    await publishHttpSignalEvent(classroom.id, handEvent);
    res.json({ classroom });
  });
  app2.post("/api/classrooms/:classroomId/moderate", requireVerifiedStaff2, async (req, res) => {
    const db = getDb();
    const session = req.authUser;
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: "Virtual classroom not found." });
      return;
    }
    if (!isUserClassroomHost(db, classroom, session)) {
      res.status(403).json({ error: "Only the assigned teacher or administrator can moderate this classroom." });
      return;
    }
    const action = sanitizeText(req.body?.action, 30);
    const targetUserId = sanitizeText(req.body?.targetUserId, 80);
    const validActions = /* @__PURE__ */ new Set([
      "mute",
      "unmute",
      "allow_speak",
      "mute_all",
      "disable_camera",
      "allow_camera",
      "admit",
      "lower_hand",
      "clear_hands",
      "remove"
    ]);
    if (!validActions.has(action)) {
      res.status(400).json({ error: "Invalid moderation action." });
      return;
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const exemptIds = /* @__PURE__ */ new Set([session.userId, classroom.createdByUserId, ...classroom.assignedTeacherIds]);
    for (const u of db.users) {
      if (u.role === "admin") exemptIds.add(u.id);
    }
    if (action === "mute_all") {
      const activeStudentIds = new Set(
        db.classroomAttendance.filter((a) => a.classroomId === classroom.id && a.status === "present" && !exemptIds.has(a.userId)).map((a) => a.userId)
      );
      for (const uid of classroom.recipientUserIds) {
        if (!exemptIds.has(uid)) activeStudentIds.add(uid);
      }
      for (const uid of activeStudentIds) {
        if (!classroom.mutedParticipantIds.includes(uid)) {
          classroom.mutedParticipantIds.push(uid);
        }
      }
      await muteAllStudentsInLiveKit(
        classroom.roomName,
        exemptIds,
        new Set(classroom.cameraBlockedParticipantIds)
      );
    } else if (action === "clear_hands") {
      classroom.raisedHandParticipantIds = [];
    } else {
      if (!targetUserId) {
        res.status(400).json({ error: "A target participant ID is required for this moderation action." });
        return;
      }
      if (action === "mute") {
        if (!classroom.mutedParticipantIds.includes(targetUserId)) {
          classroom.mutedParticipantIds.push(targetUserId);
        }
        await setLiveKitParticipantPermissions(classroom.roomName, targetUserId, {
          allowAudio: false,
          allowCamera: !classroom.cameraBlockedParticipantIds.includes(targetUserId)
        });
      } else if (action === "unmute" || action === "allow_speak") {
        classroom.mutedParticipantIds = classroom.mutedParticipantIds.filter((id) => id !== targetUserId);
        classroom.raisedHandParticipantIds = classroom.raisedHandParticipantIds.filter((id) => id !== targetUserId);
        await setLiveKitParticipantPermissions(classroom.roomName, targetUserId, {
          allowAudio: true,
          allowCamera: !classroom.cameraBlockedParticipantIds.includes(targetUserId)
        });
      } else if (action === "disable_camera") {
        if (!classroom.cameraBlockedParticipantIds.includes(targetUserId)) {
          classroom.cameraBlockedParticipantIds.push(targetUserId);
        }
        await setLiveKitParticipantPermissions(classroom.roomName, targetUserId, {
          allowAudio: !classroom.mutedParticipantIds.includes(targetUserId),
          allowCamera: false
        });
      } else if (action === "allow_camera") {
        classroom.cameraBlockedParticipantIds = classroom.cameraBlockedParticipantIds.filter(
          (id) => id !== targetUserId
        );
        await setLiveKitParticipantPermissions(classroom.roomName, targetUserId, {
          allowAudio: !classroom.mutedParticipantIds.includes(targetUserId),
          allowCamera: true
        });
      } else if (action === "admit") {
        classroom.removedParticipantIds = classroom.removedParticipantIds.filter((id) => id !== targetUserId);
        if (!classroom.admittedStudentIds.includes(targetUserId)) {
          classroom.admittedStudentIds.push(targetUserId);
        }
        if (!classroom.recipientUserIds.includes(targetUserId)) {
          classroom.recipientUserIds.push(targetUserId);
        }
      } else if (action === "lower_hand") {
        classroom.raisedHandParticipantIds = classroom.raisedHandParticipantIds.filter((id) => id !== targetUserId);
      } else if (action === "remove") {
        if (exemptIds.has(targetUserId)) {
          res.status(400).json({ error: "Cannot remove a classroom host or administrator." });
          return;
        }
        if (!classroom.removedParticipantIds.includes(targetUserId)) {
          classroom.removedParticipantIds.push(targetUserId);
        }
        classroom.admittedStudentIds = classroom.admittedStudentIds.filter((id) => id !== targetUserId);
        classroom.raisedHandParticipantIds = classroom.raisedHandParticipantIds.filter((id) => id !== targetUserId);
        const rec = db.classroomAttendance.find(
          (a) => a.classroomId === classroom.id && a.userId === targetUserId && a.status === "present"
        );
        if (rec) {
          rec.status = "left";
          rec.leftAt = nowIso;
          const joinedMs = Date.parse(rec.joinedAt);
          rec.durationSeconds = Number.isFinite(joinedMs) ? Math.max(1, Math.round((Date.now() - joinedMs) / 1e3)) : 0;
        }
        await removeLiveKitParticipant(classroom.roomName, targetUserId);
        disconnectClassroomPeer(
          classroom.id,
          targetUserId,
          "You were removed from this classroom by the teacher or administrator."
        );
        await removeHttpSignalPeer(
          classroom.id,
          targetUserId,
          "You were removed from this classroom by the teacher or administrator."
        );
      }
    }
    classroom.updatedAt = nowIso;
    saveDb(db);
    const modEvent = {
      type: "moderation:applied",
      action,
      targetUserId: targetUserId || void 0,
      classroom
    };
    broadcastClassroomEvent(classroom.id, modEvent);
    await publishHttpSignalEvent(classroom.id, modEvent);
    res.json({ classroom });
  });
  app2.get("/api/classrooms/:classroomId/attendance", requireVerifiedStaff2, (req, res) => {
    const db = getDb();
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: "Virtual classroom not found." });
      return;
    }
    if (!isUserClassroomHost(db, classroom, req.authUser)) {
      res.status(403).json({ error: "Only assigned teachers or administrators can view classroom attendance." });
      return;
    }
    const attendance = db.classroomAttendance.filter((a) => a.classroomId === classroom.id);
    const eligibleStudents = db.users.filter((u) => u.role === "student").map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      gradeLevel: u.gradeLevel,
      isAdmitted: classroom.admittedStudentIds.includes(u.id) || classroom.recipientUserIds.includes(u.id) || Array.isArray(u.grantedCourseIds) && u.grantedCourseIds.includes(classroom.courseId),
      isRemoved: classroom.removedParticipantIds.includes(u.id)
    }));
    res.json({ attendance, eligibleStudents });
  });
  app2.get("/api/classrooms/:classroomId/materials", requireAuth2, (req, res) => {
    const db = getDb();
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: "Virtual classroom not found." });
      return;
    }
    const access = canUserAccessClassroom(db, classroom, req.authUser);
    if (!access.allowed) {
      res.status(403).json({ error: access.reason || "Access denied." });
      return;
    }
    const materials = db.classroomMaterials.filter((m) => m.classroomId === classroom.id);
    res.json({ materials });
  });
  app2.post("/api/classrooms/:classroomId/materials", requireVerifiedStaff2, async (req, res) => {
    const db = getDb();
    const session = req.authUser;
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: "Virtual classroom not found." });
      return;
    }
    if (!isUserClassroomHost(db, classroom, session)) {
      res.status(403).json({ error: "Only assigned teachers or administrators can share materials." });
      return;
    }
    const title = sanitizeText(req.body?.title, 180);
    const description = sanitizeText(req.body?.description, 600);
    const kindRaw = sanitizeText(req.body?.kind, 30);
    const kind = kindRaw === "presentation" || kindRaw === "note" ? kindRaw : "document";
    const noteContent = sanitizeText(req.body?.noteContent, 15e3);
    const fileName = sanitizeText(req.body?.fileName, 160);
    const mimeType = sanitizeText(req.body?.mimeType, 120);
    const base64Data = typeof req.body?.base64Data === "string" ? req.body.base64Data.trim() : "";
    if (title.length < 2) {
      res.status(400).json({ error: "Please provide a material title (at least 2 characters)." });
      return;
    }
    const allowedMimes = /* @__PURE__ */ new Set([
      "application/pdf",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "application/vnd.ms-powerpoint",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "image/png",
      "image/jpeg",
      "text/plain"
    ]);
    let storageFileName;
    let sizeBytes;
    let safeOriginalName;
    if (base64Data) {
      if (!allowedMimes.has(mimeType)) {
        res.status(400).json({
          error: "Unsupported file format. Upload PDF, PPTX, PPT, DOCX, PNG, JPG, or TXT teaching files."
        });
        return;
      }
      const cleanB64 = base64Data.includes(",") ? base64Data.split(",")[1] : base64Data;
      const buf = Buffer.from(cleanB64, "base64");
      if (buf.length === 0 || buf.length > 5 * 1024 * 1024) {
        res.status(400).json({ error: "File must be between 1 byte and 5 MB." });
        return;
      }
      const ext = path3.extname(fileName || "").replace(/[^a-zA-Z0-9.]/g, "").slice(0, 10) || ".bin";
      const generatedName = `${classroom.id}-${Date.now()}-${crypto3.randomBytes(4).toString("hex")}${ext}`;
      const materialsDir = resolveClassroomMaterialsDir();
      const targetPath = path3.resolve(materialsDir, generatedName);
      if (!targetPath.startsWith(materialsDir + path3.sep)) {
        res.status(400).json({ error: "Invalid material filename." });
        return;
      }
      fs3.writeFileSync(targetPath, buf);
      await savePersistedBlob("classroom-materials", generatedName, buf);
      storageFileName = generatedName;
      sizeBytes = buf.length;
      safeOriginalName = fileName || `material${ext}`;
    } else if (!noteContent) {
      res.status(400).json({ error: "Please attach a teaching file or provide lesson note content." });
      return;
    }
    const material = {
      id: `mat-${Date.now()}-${crypto3.randomBytes(3).toString("hex")}`,
      classroomId: classroom.id,
      title,
      description: description || void 0,
      kind,
      fileName: safeOriginalName,
      mimeType: storageFileName ? mimeType : void 0,
      sizeBytes,
      storageFileName,
      noteContent: noteContent || void 0,
      uploadedByUserId: session.userId,
      uploadedByName: session.name,
      uploadedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    db.classroomMaterials.unshift(material);
    saveDb(db);
    res.status(201).json({ material });
  });
  app2.get("/api/classrooms/:classroomId/materials/:materialId/download", requireAuth2, async (req, res) => {
    const db = getDb();
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: "Virtual classroom not found." });
      return;
    }
    const access = canUserAccessClassroom(db, classroom, req.authUser);
    if (!access.allowed) {
      res.status(403).json({ error: access.reason || "Access denied." });
      return;
    }
    const material = db.classroomMaterials.find(
      (m) => m.id === req.params.materialId && m.classroomId === classroom.id
    );
    if (!material || !material.storageFileName) {
      res.status(404).json({ error: "Material file not found." });
      return;
    }
    const materialsDir = resolveClassroomMaterialsDir();
    const targetPath = path3.resolve(materialsDir, material.storageFileName);
    if (!targetPath.startsWith(materialsDir + path3.sep)) {
      res.status(400).json({ error: "Invalid material reference." });
      return;
    }
    const safeFileName = (material.fileName || "material").replace(/["\\\r\n]/g, "_");
    res.setHeader("Content-Type", material.mimeType || "application/octet-stream");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Disposition", `attachment; filename="${safeFileName}"`);
    if (fs3.existsSync(targetPath)) {
      res.sendFile(targetPath);
      return;
    }
    const remoteBuf = await loadPersistedBlob("classroom-materials", material.storageFileName);
    if (remoteBuf) {
      res.send(remoteBuf);
      return;
    }
    res.status(404).json({ error: "Stored file could not be located on server storage." });
  });
  app2.delete("/api/classrooms/:classroomId/materials/:materialId", requireVerifiedStaff2, async (req, res) => {
    const db = getDb();
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: "Virtual classroom not found." });
      return;
    }
    if (!isUserClassroomHost(db, classroom, req.authUser)) {
      res.status(403).json({ error: "Only assigned teachers or administrators can delete materials." });
      return;
    }
    const idx = db.classroomMaterials.findIndex(
      (m) => m.id === req.params.materialId && m.classroomId === classroom.id
    );
    if (idx === -1) {
      res.status(404).json({ error: "Material not found." });
      return;
    }
    const [removed] = db.classroomMaterials.splice(idx, 1);
    if (removed.storageFileName) {
      const materialsDir = resolveClassroomMaterialsDir();
      const targetPath = path3.resolve(materialsDir, removed.storageFileName);
      if (targetPath.startsWith(materialsDir + path3.sep) && fs3.existsSync(targetPath)) {
        try {
          fs3.unlinkSync(targetPath);
        } catch {
        }
      }
      await deletePersistedBlob("classroom-materials", removed.storageFileName);
    }
    saveDb(db);
    res.json({ ok: true });
  });
  app2.get("/api/classrooms/:classroomId/messages", requireAuth2, (req, res) => {
    const db = getDb();
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: "Virtual classroom not found." });
      return;
    }
    const access = canUserAccessClassroom(db, classroom, req.authUser);
    if (!access.allowed) {
      res.status(403).json({ error: access.reason || "Access denied." });
      return;
    }
    const messages = db.classroomMessages.filter((m) => m.classroomId === classroom.id);
    res.json({ messages });
  });
  app2.post("/api/classrooms/:classroomId/messages", requireAuth2, async (req, res) => {
    const db = getDb();
    const session = req.authUser;
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: "Virtual classroom not found." });
      return;
    }
    const access = canUserAccessClassroom(db, classroom, session);
    if (!access.allowed) {
      res.status(403).json({ error: access.reason || "Access denied." });
      return;
    }
    const text = sanitizeText(req.body?.text, 1e3);
    const kindRaw = sanitizeText(req.body?.kind, 20);
    if (kindRaw === "announcement" && !access.isHost) {
      res.status(403).json({ error: "Only classroom teachers or administrators can post announcements." });
      return;
    }
    const kind = kindRaw === "question" || kindRaw === "hand_raise" || kindRaw === "announcement" && access.isHost ? kindRaw : "message";
    if (text.length < 1) {
      res.status(400).json({ error: "Message cannot be empty." });
      return;
    }
    const message = {
      id: `cmsg-${Date.now()}-${crypto3.randomBytes(3).toString("hex")}`,
      classroomId: classroom.id,
      userId: session.userId,
      userName: session.name,
      userRole: session.role,
      kind,
      text,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    db.classroomMessages.push(message);
    if (db.classroomMessages.length > 2e3) {
      db.classroomMessages = db.classroomMessages.slice(-2e3);
    }
    saveDb(db);
    const chatEvent = {
      type: "chat:new",
      message
    };
    broadcastClassroomEvent(classroom.id, chatEvent);
    await publishHttpSignalEvent(classroom.id, chatEvent);
    res.status(201).json({ message });
  });
  app2.get("/api/admin/classrooms/monitor", requireAdmin2, async (_req, res) => {
    processDueReminders();
    const db = getDb();
    const liveKitStatus = {
      ...getLiveKitPublicStatus(),
      signalingTransport: isServerlessEnvironment2 ? "http_relay" : "websocket"
    };
    const classroomsWithStats = await Promise.all(
      db.virtualClassrooms.map(async (cls) => {
        const attendance = db.classroomAttendance.filter((a) => a.classroomId === cls.id);
        const presentCount = attendance.filter((a) => a.status === "present").length;
        const liveKitParticipants = cls.status === "live" && liveKitStatus.livekitConfigured ? await listLiveKitParticipantsSafe(cls.roomName) : [];
        const signalingParticipants = cls.status === "live" ? getLiveSignalingParticipants(cls.id) : [];
        const httpParticipants = cls.status === "live" ? await getHttpSignalPeers(cls.id) : [];
        const activeCount = Math.max(
          presentCount,
          liveKitParticipants.length,
          signalingParticipants.length,
          httpParticipants.length
        );
        return {
          ...cls,
          presentCount: activeCount,
          activeParticipants: activeCount,
          totalAttendanceCount: attendance.length,
          totalAttendanceRecords: attendance.length,
          materialsCount: db.classroomMaterials.filter((m) => m.classroomId === cls.id).length,
          messagesCount: db.classroomMessages.filter((m) => m.classroomId === cls.id).length
        };
      })
    );
    const liveCount = classroomsWithStats.filter((c) => c.status === "live").length;
    const scheduledCount = classroomsWithStats.filter((c) => c.status === "scheduled").length;
    const endedCount = classroomsWithStats.filter((c) => c.status === "ended").length;
    res.json({
      mediaStatus: liveKitStatus,
      classrooms: classroomsWithStats,
      liveCount,
      scheduledCount,
      endedCount,
      recentAttendance: db.classroomAttendance.slice(0, 100)
    });
  });
  function buildCallableDirectory(db, excludeUserId) {
    return db.users.filter((u) => {
      if (u.id === excludeUserId) return false;
      if (u.isSuspended) return false;
      if (u.role === "instructor" && (u.teacherStatus || "Pending Verification") !== "Verified") {
        return false;
      }
      return u.role === "student" || u.role === "instructor" || u.role === "admin";
    }).map((u) => ({
      id: u.id,
      name: u.name,
      role: u.role,
      gradeLevel: u.gradeLevel || (u.role === "admin" ? "Administration" : u.role === "instructor" ? "Faculty" : "Student"),
      subjectSpecialization: u.subjectSpecialization,
      teacherStatus: u.teacherStatus
    })).sort((a, b) => {
      const order = { admin: 0, instructor: 1, student: 2 };
      if (order[a.role] !== order[b.role]) return order[a.role] - order[b.role];
      return a.name.localeCompare(b.name);
    });
  }
  app2.get("/api/meetings/directory", requireVerifiedStaff2, (req, res) => {
    const db = getDb();
    const people = buildCallableDirectory(db, req.authUser.userId);
    res.json({
      people,
      counts: {
        teachers: people.filter((p) => p.role === "instructor").length,
        students: people.filter((p) => p.role === "student").length,
        admins: people.filter((p) => p.role === "admin").length
      }
    });
  });
  app2.get("/api/meetings/incoming", requireAuth2, (req, res) => {
    const db = getDb();
    const session = req.authUser;
    const incomingCalls = [];
    let liveInvitedCount = 0;
    for (const cls of db.virtualClassrooms) {
      if (cls.status !== "live") continue;
      if (cls.sessionKind !== "meeting" && cls.sessionKind !== "group_call") continue;
      if (cls.removedParticipantIds.includes(session.userId)) continue;
      const invited = Array.isArray(cls.invitedUserIds) ? cls.invitedUserIds : [];
      if (!invited.includes(session.userId)) continue;
      liveInvitedCount += 1;
      if (cls.createdByUserId === session.userId) continue;
      const rsvp = cls.inviteResponses?.[session.userId]?.status;
      if (rsvp === "ringing") {
        incomingCalls.push({
          meetingId: cls.id,
          topic: cls.topic,
          meetingPurpose: cls.meetingPurpose || (cls.sessionKind === "group_call" ? "Group Video Call" : "Meeting"),
          sessionKind: cls.sessionKind,
          callerUserId: cls.createdByUserId,
          callerName: cls.createdByName,
          invitedCount: invited.length,
          allowAudioOnly: cls.allowAudioOnly !== false,
          ringStartedAt: cls.ringStartedAt || cls.startedAt || cls.updatedAt,
          joinPath: `/meetings?room=${encodeURIComponent(cls.id)}`
        });
      }
    }
    incomingCalls.sort((a, b) => new Date(b.ringStartedAt).getTime() - new Date(a.ringStartedAt).getTime());
    res.json({ incomingCalls, liveInvitedCount });
  });
  app2.post("/api/meetings", requireVerifiedStaff2, async (req, res) => {
    const db = getDb();
    const session = req.authUser;
    const mode = sanitizeText(req.body?.mode, 20) === "scheduled" ? "scheduled" : "instant";
    const topicInput = sanitizeText(req.body?.topic, 180);
    const meetingPurpose = sanitizeText(req.body?.meetingPurpose, 80) || (mode === "instant" ? "Group Video Call" : "Scheduled Meeting");
    const description = sanitizeText(req.body?.description, 600);
    const audiencePreset = sanitizeText(req.body?.audiencePreset, 40) || "selected";
    const durationMinutes = Math.max(15, Math.min(240, Number(req.body?.durationMinutes) || 45));
    const allowAudioOnly = req.body?.allowAudioOnly !== false;
    const rawIds = Array.isArray(req.body?.invitedUserIds) ? req.body.invitedUserIds.map((x) => sanitizeText(x, 80)).filter(Boolean) : [];
    const directory = buildCallableDirectory(db, session.userId);
    const directoryMap = new Map(directory.map((p) => [p.id, p]));
    const selectedSet = /* @__PURE__ */ new Set();
    if (audiencePreset === "all_teachers") {
      for (const p of directory) {
        if (p.role === "instructor") selectedSet.add(p.id);
      }
    } else if (audiencePreset === "all_students") {
      for (const p of directory) {
        if (p.role === "student") selectedSet.add(p.id);
      }
    } else if (audiencePreset === "all_staff_and_students") {
      for (const p of directory) {
        selectedSet.add(p.id);
      }
    }
    for (const uid of rawIds) {
      if (directoryMap.has(uid)) {
        selectedSet.add(uid);
      }
    }
    const invitedParticipants = Array.from(selectedSet).map((uid) => directoryMap.get(uid)).filter((p) => Boolean(p)).map((p) => ({
      id: p.id,
      name: p.name,
      role: p.role,
      gradeLevel: p.gradeLevel
    }));
    if (invitedParticipants.length === 0 && mode === "instant") {
      res.status(400).json({ error: "Please select at least one student or teacher to call." });
      return;
    }
    const now = /* @__PURE__ */ new Date();
    const nowIso = now.toISOString();
    let startDate = now;
    let dateStr = nowIso.slice(0, 10);
    let timeStr = nowIso.slice(11, 16);
    if (mode === "scheduled") {
      const reqDate = sanitizeText(req.body?.date, 20);
      const reqTime = sanitizeText(req.body?.time, 20);
      const parsed = parseGhanaDateTime2(reqDate, reqTime);
      if (!parsed) {
        res.status(400).json({ error: "Please provide a valid meeting date (YYYY-MM-DD) and time (HH:MM, Ghana GMT)." });
        return;
      }
      startDate = parsed;
      dateStr = reqDate;
      timeStr = reqTime;
    }
    const defaultTopic = invitedParticipants.length === 1 ? `${meetingPurpose} with ${invitedParticipants[0].name}` : `${meetingPurpose} (${invitedParticipants.length} participants)`;
    const topic = topicInput.length >= 3 ? topicInput : defaultTopic;
    const meetingId = `mtg-${Date.now()}-${crypto3.randomBytes(3).toString("hex")}`;
    const roomName = `bhg-mtg-${meetingId.replace(/[^a-zA-Z0-9-]/g, "").toLowerCase()}`;
    const sessionKind = mode === "instant" ? "group_call" : "meeting";
    const invitedUserIds = invitedParticipants.map((p) => p.id);
    const invitedStudentIds = invitedParticipants.filter((p) => p.role === "student").map((p) => p.id);
    const invitedTeacherIds = invitedParticipants.filter((p) => p.role === "instructor").map((p) => p.id);
    const recipientUserIds = Array.from(/* @__PURE__ */ new Set([session.userId, ...invitedUserIds]));
    const inviteResponses = {};
    for (const uid of invitedUserIds) {
      inviteResponses[uid] = {
        status: mode === "instant" ? "ringing" : "invited",
        updatedAt: nowIso
      };
    }
    const classroom = {
      id: meetingId,
      roomName,
      joinPath: `/meetings?room=${meetingId}`,
      sessionKind,
      meetingPurpose,
      invitedUserIds,
      invitedParticipantSummaries: invitedParticipants,
      inviteResponses,
      ringStartedAt: mode === "instant" ? nowIso : void 0,
      courseId: "",
      courseTitle: meetingPurpose,
      subjectName: meetingPurpose,
      level: "SHS / WASSCE",
      className: "Group Call & Meeting",
      topic,
      description: description || void 0,
      date: dateStr,
      time: timeStr,
      startTimeIso: startDate.toISOString(),
      durationMinutes,
      maxParticipants: MAX_CLASSROOM_PARTICIPANTS,
      status: mode === "instant" ? "live" : "scheduled",
      startedAt: mode === "instant" ? nowIso : void 0,
      allowAudioOnly,
      reminderLeadMinutes: 0,
      remindAtIso: nowIso,
      reminderStatus: "delivered",
      deliveredAt: nowIso,
      assignedTeacherIds: [session.userId],
      teacherNames: [session.name],
      studentCount: invitedStudentIds.length,
      teacherCount: invitedTeacherIds.length + (session.role === "instructor" ? 1 : 0),
      recipientUserIds,
      admittedStudentIds: invitedStudentIds,
      mutedParticipantIds: [],
      cameraBlockedParticipantIds: [],
      raisedHandParticipantIds: [],
      removedParticipantIds: [],
      createdByUserId: session.userId,
      createdByName: session.name,
      createdAt: nowIso,
      updatedAt: nowIso
    };
    const scheduledLabel = mode === "instant" ? "Live Now" : formatGhanaDateTimeLabel2(startDate.toISOString(), durationMinutes);
    const recipientEmails = invitedUserIds.map((uid) => db.users.find((u) => u.id === uid)?.email).filter((e) => Boolean(e));
    const reminder = {
      id: `rem-${Date.now()}-${crypto3.randomBytes(3).toString("hex")}`,
      classroomId: meetingId,
      classroomJoinPath: classroom.joinPath,
      courseId: "",
      courseTitle: meetingPurpose,
      subject: meetingPurpose,
      level: "SHS / WASSCE",
      lessonId: meetingId,
      lessonTitle: topic,
      scheduledTime: scheduledLabel,
      date: dateStr,
      time: timeStr,
      startTimeIso: startDate.toISOString(),
      durationMinutes,
      reminderLeadMinutes: 0,
      remindAtIso: nowIso,
      reminderStatus: "delivered",
      deliveredAt: nowIso,
      recipientUserIds,
      recipientEmails,
      teacherNames: [session.name],
      studentCount: invitedStudentIds.length,
      teacherCount: invitedTeacherIds.length,
      studentReminderMessage: mode === "instant" ? `${session.name} is calling you into a live group video call: "${topic}". Join now in B.H.G Meetings.` : `Meeting Invitation (${scheduledLabel}): ${session.name} invited you to "${topic}".`,
      teacherReminderMessage: mode === "instant" ? `${session.name} started a live staff/group video call: "${topic}". Join now in B.H.G Meetings.` : `Meeting Invitation (${scheduledLabel}): ${session.name} invited you to "${topic}".`,
      readByUserIds: [session.userId],
      createdBy: session.name,
      createdAt: nowIso
    };
    classroom.reminderId = reminder.id;
    db.virtualClassrooms.unshift(classroom);
    db.reminders.unshift(reminder);
    await ensureLiveKitRoom(classroom.roomName, classroom.maxParticipants);
    saveDb(db);
    res.status(201).json({ meeting: classroom, reminder });
  });
  app2.post("/api/meetings/:meetingId/invite", requireVerifiedStaff2, (req, res) => {
    const db = getDb();
    const session = req.authUser;
    const meeting = db.virtualClassrooms.find((c) => c.id === req.params.meetingId);
    if (!meeting) {
      res.status(404).json({ error: "Meeting not found." });
      return;
    }
    if (!isUserClassroomHost(db, meeting, session)) {
      res.status(403).json({ error: "Only the meeting host or an administrator can invite participants." });
      return;
    }
    const rawIds = Array.isArray(req.body?.userIds) ? req.body.userIds.map((x) => sanitizeText(x, 80)).filter(Boolean) : [];
    const ringNow = req.body?.ringNow !== false;
    const directory = buildCallableDirectory(db, session.userId);
    const directoryMap = new Map(directory.map((p) => [p.id, p]));
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const invitedSet = new Set(meeting.invitedUserIds || []);
    const recipientSet = new Set(meeting.recipientUserIds || []);
    const admittedSet = new Set(meeting.admittedStudentIds || []);
    const removedSet = new Set(meeting.removedParticipantIds || []);
    const summariesMap = new Map(
      (meeting.invitedParticipantSummaries || []).map((s) => [s.id, s])
    );
    const responses = { ...meeting.inviteResponses || {} };
    let addedCount = 0;
    for (const uid of rawIds) {
      const person = directoryMap.get(uid);
      if (!person) continue;
      if (!invitedSet.has(uid)) addedCount += 1;
      invitedSet.add(uid);
      recipientSet.add(uid);
      removedSet.delete(uid);
      if (person.role === "student") {
        admittedSet.add(uid);
      }
      summariesMap.set(uid, {
        id: person.id,
        name: person.name,
        role: person.role,
        gradeLevel: person.gradeLevel
      });
      if (responses[uid]?.status !== "accepted") {
        responses[uid] = {
          status: meeting.status === "live" && ringNow ? "ringing" : "invited",
          updatedAt: nowIso
        };
      }
    }
    meeting.invitedUserIds = Array.from(invitedSet);
    meeting.recipientUserIds = Array.from(recipientSet);
    meeting.admittedStudentIds = Array.from(admittedSet);
    meeting.removedParticipantIds = Array.from(removedSet);
    meeting.invitedParticipantSummaries = Array.from(summariesMap.values());
    meeting.inviteResponses = responses;
    meeting.studentCount = meeting.invitedParticipantSummaries.filter((p) => p.role === "student").length;
    meeting.teacherCount = meeting.invitedParticipantSummaries.filter((p) => p.role === "instructor").length;
    if (meeting.status === "live" && ringNow) {
      meeting.ringStartedAt = nowIso;
    }
    meeting.updatedAt = nowIso;
    saveDb(db);
    res.json({ meeting, addedCount });
  });
  app2.post("/api/meetings/:meetingId/ring", requireVerifiedStaff2, async (req, res) => {
    const db = getDb();
    const session = req.authUser;
    const meeting = db.virtualClassrooms.find((c) => c.id === req.params.meetingId);
    if (!meeting) {
      res.status(404).json({ error: "Meeting not found." });
      return;
    }
    if (!isUserClassroomHost(db, meeting, session)) {
      res.status(403).json({ error: "Only the meeting host or an administrator can ring participants." });
      return;
    }
    if (meeting.status === "ended") {
      res.status(400).json({ error: "This meeting has already ended." });
      return;
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    if (meeting.status === "scheduled") {
      meeting.status = "live";
      meeting.startedAt = nowIso;
      await ensureLiveKitRoom(meeting.roomName, meeting.maxParticipants);
    }
    const targetIds = Array.isArray(req.body?.userIds) && req.body.userIds.length > 0 ? req.body.userIds.map((x) => sanitizeText(x, 80)).filter(Boolean) : meeting.invitedUserIds || [];
    const responses = { ...meeting.inviteResponses || {} };
    let rungCount = 0;
    for (const uid of targetIds) {
      if (uid === session.userId) continue;
      if (!meeting.invitedUserIds?.includes(uid)) continue;
      const isAlreadyPresent = db.classroomAttendance.some(
        (a) => a.classroomId === meeting.id && a.userId === uid && a.status === "present"
      );
      if (isAlreadyPresent) continue;
      responses[uid] = { status: "ringing", updatedAt: nowIso };
      rungCount += 1;
    }
    meeting.inviteResponses = responses;
    meeting.ringStartedAt = nowIso;
    meeting.updatedAt = nowIso;
    saveDb(db);
    res.json({ meeting, rungCount });
  });
  app2.post("/api/meetings/:meetingId/respond", requireAuth2, (req, res) => {
    const db = getDb();
    const session = req.authUser;
    const meeting = db.virtualClassrooms.find((c) => c.id === req.params.meetingId);
    if (!meeting) {
      res.status(404).json({ error: "Meeting not found." });
      return;
    }
    const access = canUserAccessClassroom(db, meeting, session);
    if (!access.allowed) {
      res.status(403).json({ error: "You are not invited to this meeting." });
      return;
    }
    const responseRaw = sanitizeText(req.body?.response, 20);
    if (responseRaw !== "accepted" && responseRaw !== "declined") {
      res.status(400).json({ error: "Response must be accepted or declined." });
      return;
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    meeting.inviteResponses = {
      ...meeting.inviteResponses || {},
      [session.userId]: { status: responseRaw, updatedAt: nowIso }
    };
    meeting.updatedAt = nowIso;
    saveDb(db);
    const rsvpPayload = {
      type: "meeting:rsvp",
      classroomId: meeting.id,
      userId: session.userId,
      userName: session.name,
      status: responseRaw,
      updatedAt: nowIso
    };
    broadcastClassroomEvent(meeting.id, rsvpPayload);
    void publishHttpSignalEvent(meeting.id, rsvpPayload);
    res.json({ meeting, response: responseRaw });
  });
  return { processDueReminders, canUserAccessClassroom };
}

// server.ts
dotenv.config();
function extractBearer(req) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) return null;
  const token = header.slice("Bearer ".length).trim();
  return verifySessionToken(token);
}
function requireAuth(req, res, next) {
  const session = extractBearer(req);
  if (!session) {
    res.status(401).json({ error: "Authentication required. Please sign in." });
    return;
  }
  req.authUser = session;
  next();
}
function getTeacherAccessRejectionReason(db, session) {
  if (!session) return "Authentication required.";
  if (session.role === "admin") return null;
  if (session.role !== "instructor") return "Instructor or administrator access required.";
  const user = db.users.find((u) => u.id === session.userId);
  if (!user) return "Teacher account not found.";
  if (user.isSuspended) {
    return user.suspensionReason ? `Your B.H.G teacher account is currently suspended: ${user.suspensionReason}` : "Your B.H.G teacher account has been suspended by Administration. Please contact B.H.G Administration.";
  }
  const status = user.teacherStatus || "Pending Verification";
  if (status === "Rejected") {
    return "Your teacher application was not approved. Restricted teaching tools are disabled for this account.";
  }
  if (status !== "Verified") {
    return "Your teacher account status is Pending Verification. You can review your application status, and restricted teaching tools will unlock once B.H.G Administration approves your account.";
  }
  return null;
}
function isVerifiedStaffSession(db, session) {
  if (!session) return false;
  if (session.role === "admin") return true;
  if (session.role !== "instructor") return false;
  return getTeacherAccessRejectionReason(db, session) === null;
}
function requireVerifiedStaff(req, res, next) {
  const session = extractBearer(req);
  if (!session) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  if (session.role !== "admin" && session.role !== "instructor") {
    res.status(403).json({ error: "Instructor or administrator access required." });
    return;
  }
  if (session.role === "instructor") {
    const db = getDb();
    const rejection = getTeacherAccessRejectionReason(db, session);
    if (rejection) {
      res.status(403).json({ error: rejection });
      return;
    }
  }
  req.authUser = session;
  next();
}
function requireAdmin(req, res, next) {
  const session = extractBearer(req);
  if (!session) {
    res.status(401).json({ error: "Administrator authentication required." });
    return;
  }
  if (session.role !== "admin") {
    res.status(403).json({ error: "Administrator privileges required for this action." });
    return;
  }
  req.authUser = session;
  next();
}
function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}
function paramStr(value) {
  if (Array.isArray(value)) return value[0] || "";
  return value || "";
}
function getStudentTrackForSession(db, session) {
  if (!session || session.role !== "student") return null;
  const user = db.users.find((u) => u.id === session.userId);
  if (!user) return null;
  return resolveUserTrack(user.gradeLevel);
}
function hasCourseAccess(db, session, courseId) {
  if (!session) return false;
  const course = db.courses.find((c) => c.id === courseId);
  if (!course) return false;
  if (isVerifiedStaffSession(db, session)) return true;
  if (session.role !== "student") return false;
  const user = db.users.find((u) => u.id === session.userId);
  if (!user) return false;
  if (resolveUserTrack(user.gradeLevel) !== course.level) {
    return false;
  }
  return Array.isArray(user.grantedCourseIds) && user.grantedCourseIds.includes(courseId);
}
function sanitizeCourseForViewer(course, hasFullAccess, includeAnswerKeys = false) {
  return {
    ...course,
    modules: (Array.isArray(course.modules) ? course.modules : []).map((mod) => ({
      ...mod,
      lessons: (Array.isArray(mod.lessons) ? mod.lessons : []).map((les) => {
        const unlocked = hasFullAccess || Boolean(les.isFreePreview);
        if (!unlocked) {
          return {
            id: les.id,
            title: les.title,
            type: les.type,
            durationMinutes: les.durationMinutes,
            summary: les.summary,
            contentMarkdown: [],
            isFreePreview: false,
            isLocked: true
          };
        }
        return {
          ...les,
          classroomId: hasFullAccess ? les.classroomId : void 0,
          classroomJoinPath: hasFullAccess ? les.classroomJoinPath : void 0,
          classroomScheduledAt: hasFullAccess ? les.classroomScheduledAt : void 0,
          isLocked: false,
          quizQuestions: Array.isArray(les.quizQuestions) ? les.quizQuestions.map(
            (q) => includeAnswerKeys ? {
              id: q.id,
              prompt: q.prompt,
              options: q.options,
              correctIndex: q.correctIndex,
              explanation: q.explanation
            } : {
              id: q.id,
              prompt: q.prompt,
              options: q.options
            }
          ) : void 0
        };
      })
    }))
  };
}
function parseGhanaDateTime(dateStr, timeStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !/^\d{2}:\d{2}$/.test(timeStr)) {
    return null;
  }
  const dt = /* @__PURE__ */ new Date(`${dateStr}T${timeStr}:00.000Z`);
  if (Number.isNaN(dt.getTime())) return null;
  const [y, m, d] = dateStr.split("-").map(Number);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d) {
    return null;
  }
  return dt;
}
function formatGhanaDateTimeLabel(isoString, durationMinutes) {
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return isoString;
  const formatted = new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Africa/Accra"
  }).format(dt);
  return durationMinutes ? `${formatted} GMT (${durationMinutes} mins)` : `${formatted} GMT`;
}
function getAllLessonIds(course) {
  return course.modules.flatMap((m) => m.lessons.map((l) => l.id));
}
var isServerlessEnvironment = process.env.VERCEL === "1" || Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);
function resolvePublicBaseUrl(req) {
  const envUrl = (process.env.APP_URL || "").trim().replace(/\/+$/, "");
  if (envUrl && envUrl !== "MY_APP_URL" && /^https?:\/\//i.test(envUrl)) {
    return envUrl;
  }
  const proto = req.headers["x-forwarded-proto"]?.split(",")[0]?.trim() || req.protocol || "https";
  const host = req.headers["x-forwarded-host"]?.split(",")[0]?.trim() || req.get("host") || process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() || process.env.VERCEL_URL?.trim() || "localhost:3000";
  return `${proto}://${host}`;
}
function createServerlessApp(options) {
  const effectiveServerless = options?.serverless ?? isServerlessEnvironment;
  const app2 = express();
  app2.set("trust proxy", 1);
  const authRateMap = /* @__PURE__ */ new Map();
  function checkRateLimit(bucketKey, maxRequests, windowMs) {
    const now = Date.now();
    const recent = (authRateMap.get(bucketKey) || []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxRequests) {
      authRateMap.set(bucketKey, recent);
      return false;
    }
    recent.push(now);
    authRateMap.set(bucketKey, recent);
    if (authRateMap.size > 2e3) {
      for (const [k, list] of authRateMap.entries()) {
        if (list.every((ts) => now - ts >= windowMs)) {
          authRateMap.delete(k);
        }
      }
    }
    return true;
  }
  function getClientIp(req) {
    const xff = req.headers["x-forwarded-for"];
    if (typeof xff === "string" && xff.trim()) {
      return xff.split(",")[0].trim();
    }
    return req.ip || "unknown";
  }
  app2.use("/api/admin/ai-classroom-voice", express.json({ limit: "8mb" }));
  app2.use("/api/classrooms", express.json({ limit: "10mb" }));
  app2.use("/api/teacher-applications", express.json({ limit: "16mb" }));
  app2.use("/api/teacher/ai-generate-questions", express.json({ limit: "24mb" }));
  app2.use(express.json({ limit: "1mb" }));
  let initialRemoteHydrationDone = false;
  app2.use("/api", async (req, res, next) => {
    try {
      if (isRemoteStorageConfigured()) {
        const isSignalRelay = /^\/classrooms\/[^/]+\/signal\//.test(req.path);
        const isMutation = !isSignalRelay && (req.method === "POST" || req.method === "PUT" || req.method === "PATCH" || req.method === "DELETE");
        const forceRefresh = !initialRemoteHydrationDone || isMutation;
        await hydrateDbFromRemote(forceRefresh);
        initialRemoteHydrationDone = true;
        if (isMutation) {
          const origJson = res.json.bind(res);
          res.json = ((body) => {
            flushPendingDbWrites().catch(() => {
            }).finally(() => {
              if (!res.headersSent) {
                origJson(body);
              }
            });
            return res;
          });
        }
      }
      next();
    } catch (err) {
      next(err);
    }
  });
  app2.get("/api/health", (_req, res) => {
    const storage = getStorageDiagnostics();
    res.json({
      ok: true,
      platform: "B.H.G Education Consult LMS",
      storage: {
        backend: storage.backend,
        durable: storage.durable,
        integrityOk: storage.integrityOk,
        backupCount: storage.backupCount,
        lastSavedAt: storage.lastSavedAt
      }
    });
  });
  app2.get("/api/auth/admin-status", (_req, res) => {
    const db = getDb();
    const envPasscode = process.env.ADMIN_PASSCODE?.trim() || "";
    res.json({
      configuredViaEnv: envPasscode.length > 0,
      claimed: Boolean(db.adminConfig?.claimedHash && db.adminConfig?.claimedSalt)
    });
  });
  function sanitizeAssignedSubjects(rawList, courses) {
    if (!Array.isArray(rawList)) return [];
    const catalog = getAllCatalogSubjects(courses);
    const catalogByKey = new Map(catalog.map((item) => [makeTeacherSubjectKey(item), item]));
    const validCourseIds = new Set(courses.map((c) => c.id));
    const validLevels = ["Upper Primary", "JHS / BECE", "SHS / WASSCE"];
    const dedup = /* @__PURE__ */ new Map();
    for (const raw of rawList.slice(0, 50)) {
      if (!raw || typeof raw !== "object") continue;
      const obj = raw;
      const subjectName = sanitizeText(obj.subjectName, 80);
      const levelRaw = sanitizeText(obj.level, 30);
      const category = sanitizeText(obj.category, 60) || "General Subjects";
      const programme = sanitizeText(obj.programme, 60) || void 0;
      const businessOption = sanitizeText(obj.businessOption, 60) || void 0;
      const requestedCourseId = sanitizeText(obj.linkedCourseId, 80);
      if (!subjectName || !validLevels.includes(levelRaw)) continue;
      const exactKey = makeTeacherSubjectKey({
        level: levelRaw,
        category,
        programme,
        subjectName
      });
      const matchedCatalog = catalogByKey.get(exactKey) || catalog.find(
        (cat) => cat.level === levelRaw && cat.subjectName.toLowerCase() === subjectName.toLowerCase()
      );
      const linkedCourseId = (requestedCourseId && validCourseIds.has(requestedCourseId) ? requestedCourseId : "") || matchedCatalog?.linkedCourseId || courses.find((c) => c.level === levelRaw)?.id || "";
      if (!linkedCourseId) continue;
      const entry = {
        subjectName: matchedCatalog?.subjectName || subjectName,
        level: levelRaw,
        category: matchedCatalog?.category || category,
        programme: programme || matchedCatalog?.programme,
        businessOption: businessOption || matchedCatalog?.businessOption,
        linkedCourseId
      };
      dedup.set(makeTeacherSubjectKey(entry), entry);
    }
    return Array.from(dedup.values());
  }
  function enrichPublicUser(user, courses) {
    const pub = toPublicUser(user);
    if (pub.role === "instructor") {
      const resolved = resolveTeacherAssignedSubjects(pub, courses);
      pub.assignedSubjects = resolved;
    }
    return pub;
  }
  app2.get("/api/auth/me", (req, res) => {
    const session = extractBearer(req);
    if (!session) {
      res.status(401).json({ error: "Not authenticated" });
      return;
    }
    const db = getDb();
    if (session.userId === "admin-root") {
      res.json({
        user: {
          id: "admin-root",
          name: db.adminConfig.claimedName || "B.H.G Administrator",
          email: db.adminConfig.claimedEmail || "bhgeduconsult7@gmail.com",
          role: "admin",
          gradeLevel: "Administration",
          grantedCourseIds: [],
          subjectAccess: {},
          createdAt: "2026-01-01T00:00:00.000Z"
        }
      });
      return;
    }
    const user = db.users.find((u) => u.id === session.userId);
    if (!user) {
      res.status(401).json({ error: "Session user not found" });
      return;
    }
    res.json({ user: enrichPublicUser(user, db.courses) });
  });
  app2.post("/api/auth/register", (req, res) => {
    if (!checkRateLimit(`register:${getClientIp(req)}`, 15, 15 * 60 * 1e3)) {
      res.status(429).json({ error: "Too many registration attempts. Please wait a few minutes and try again." });
      return;
    }
    const name = sanitizeText(req.body?.name, 80);
    const email = sanitizeText(req.body?.email, 120).toLowerCase();
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const gradeLevel = sanitizeText(req.body?.gradeLevel, 40) || "JHS 3 / BECE";
    const shsProgrammeRaw = sanitizeText(req.body?.shsProgramme, 30);
    const shsProgramme = SHS_PROGRAMMES.includes(shsProgrammeRaw) ? shsProgrammeRaw : void 0;
    const subjectSpecialization = sanitizeText(req.body?.subjectSpecialization, 200);
    const requestedRole = req.body?.role === "instructor" ? "instructor" : "student";
    if (name.length < 2) {
      res.status(400).json({ error: "Please enter your full name (at least 2 characters)." });
      return;
    }
    if (!isValidEmail(email)) {
      res.status(400).json({ error: "Please provide a valid email address." });
      return;
    }
    if (password.length < 6 || password.length > 100) {
      res.status(400).json({ error: "Password must be between 6 and 100 characters." });
      return;
    }
    const db = getDb();
    if (db.users.some((u) => u.email === email)) {
      res.status(409).json({ error: "An account with this email already exists. Please sign in." });
      return;
    }
    const sanitizedSubjects = requestedRole === "instructor" ? sanitizeAssignedSubjects(req.body?.assignedSubjects, db.courses) : [];
    const derivedSpec = requestedRole === "instructor" ? subjectSpecialization || (sanitizedSubjects.length > 0 ? Array.from(new Set(sanitizedSubjects.map((s) => s.subjectName))).join(", ").slice(0, 200) : "General Studies") : void 0;
    const resolvedTrack = resolveUserTrack(gradeLevel);
    const { hash, salt } = hashPassword(password);
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const newUserId = `usr_${crypto4.randomUUID()}`;
    const applicationId = requestedRole === "instructor" ? `tapp_${crypto4.randomUUID()}` : void 0;
    const newUser = {
      id: newUserId,
      name,
      email,
      role: requestedRole,
      gradeLevel: requestedRole === "instructor" ? "Faculty Tutor" : gradeLevel,
      shsProgramme: requestedRole === "student" && resolvedTrack === "SHS / WASSCE" ? shsProgramme || "Science" : void 0,
      subjectSpecialization: derivedSpec,
      assignedSubjects: requestedRole === "instructor" && sanitizedSubjects.length > 0 ? sanitizedSubjects : void 0,
      teacherStatus: requestedRole === "instructor" ? "Pending Verification" : void 0,
      isSuspended: false,
      teacherApplicationId: applicationId,
      grantedCourseIds: [],
      subjectAccess: {},
      passwordHash: hash,
      salt,
      createdAt: nowIso
    };
    db.users.push(newUser);
    if (requestedRole === "instructor" && applicationId) {
      const levels = Array.from(new Set(sanitizedSubjects.map((s) => s.level)));
      db.teacherApplications.unshift({
        id: applicationId,
        referenceCode: `BHG-TCH-${crypto4.randomInt(1e3, 9999)}`,
        userId: newUserId,
        fullName: name,
        email,
        phone: sanitizeText(req.body?.phone, 40) || "Not provided yet",
        location: sanitizeText(req.body?.location, 120) || "Ghana",
        schoolOrInstitution: sanitizeText(req.body?.schoolOrInstitution, 140) || "Not specified yet",
        educationalLevels: levels.length > 0 ? levels : ["JHS / BECE"],
        subjectsTaught: sanitizedSubjects,
        yearsExperience: Math.max(0, Math.min(60, Number(req.body?.yearsExperience) || 0)),
        experienceSummary: sanitizeText(req.body?.experienceSummary, 1e3) || "Registered via quick portal.",
        qualifications: sanitizeText(req.body?.qualifications, 300) || "Pending document submission",
        documents: [],
        status: "Pending Verification",
        documentsVerified: false,
        createdAt: nowIso,
        updatedAt: nowIso
      });
    }
    saveDb(db);
    const pub = enrichPublicUser(newUser, db.courses);
    const token = signSessionToken(pub);
    res.status(201).json({ token, user: pub });
  });
  app2.post("/api/auth/login", (req, res) => {
    const email = sanitizeText(req.body?.email, 120).toLowerCase();
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const expectedRole = sanitizeText(req.body?.expectedRole, 20);
    if (!checkRateLimit(`login:${getClientIp(req)}:${email}`, 20, 15 * 60 * 1e3)) {
      res.status(429).json({ error: "Too many login attempts. Please wait 15 minutes and try again." });
      return;
    }
    if (!isValidEmail(email) || !password) {
      res.status(400).json({ error: "Valid email and password are required." });
      return;
    }
    const db = getDb();
    const user = db.users.find((u) => u.email === email);
    if (!user || !verifyPassword(password, user.passwordHash, user.salt)) {
      res.status(401).json({ error: "Invalid email or password." });
      return;
    }
    if (expectedRole === "student" && user.role !== "student") {
      res.status(403).json({ error: "This account belongs to a Teacher. Please use the Teacher Login section." });
      return;
    }
    if (expectedRole === "instructor" && user.role !== "instructor") {
      res.status(403).json({ error: "This account is registered as a Student. Please use the Student Login section." });
      return;
    }
    const pub = enrichPublicUser(user, db.courses);
    const token = signSessionToken(pub);
    res.json({ token, user: pub });
  });
  app2.post("/api/auth/claim-admin", (req, res) => {
    if (!checkRateLimit(`claim-admin:${getClientIp(req)}`, 10, 15 * 60 * 1e3)) {
      res.status(429).json({ error: "Too many setup attempts. Please wait 15 minutes and try again." });
      return;
    }
    const db = getDb();
    const envPasscode = process.env.ADMIN_PASSCODE?.trim() || "";
    if (envPasscode.length > 0) {
      res.status(403).json({ error: "Administrator passcode is already configured via server environment." });
      return;
    }
    if (db.adminConfig.claimedHash) {
      res.status(409).json({ error: "Administrator account has already been claimed. Please sign in." });
      return;
    }
    const name = sanitizeText(req.body?.name, 80) || "B.H.G Administrator";
    const email = sanitizeText(req.body?.email, 120).toLowerCase() || "bhgeduconsult7@gmail.com";
    const passcode = typeof req.body?.passcode === "string" ? req.body.passcode : "";
    if (passcode.length < 6 || passcode.length > 100) {
      res.status(400).json({ error: "Administrator passcode must be at least 6 characters." });
      return;
    }
    const { hash, salt } = hashPassword(passcode);
    db.adminConfig = {
      claimedHash: hash,
      claimedSalt: salt,
      claimedEmail: email,
      claimedName: name
    };
    saveDb(db);
    const adminUser = {
      id: "admin-root",
      name,
      email,
      role: "admin",
      gradeLevel: "Administration",
      grantedCourseIds: [],
      subjectAccess: {},
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    const token = signSessionToken(adminUser);
    res.status(201).json({ token, user: adminUser });
  });
  app2.post("/api/auth/admin-login", (req, res) => {
    if (!checkRateLimit(`admin-login:${getClientIp(req)}`, 12, 15 * 60 * 1e3)) {
      res.status(429).json({ error: "Too many administrator sign-in attempts. Please wait 15 minutes and try again." });
      return;
    }
    const passcode = typeof req.body?.passcode === "string" ? req.body.passcode : "";
    if (!passcode) {
      res.status(400).json({ error: "Administrator passcode is required." });
      return;
    }
    const db = getDb();
    const envPasscode = process.env.ADMIN_PASSCODE?.trim() || "";
    let valid = false;
    if (envPasscode.length > 0) {
      valid = safeCompareStrings(passcode, envPasscode);
    } else if (db.adminConfig.claimedHash && db.adminConfig.claimedSalt) {
      valid = verifyPassword(passcode, db.adminConfig.claimedHash, db.adminConfig.claimedSalt);
    } else {
      res.status(400).json({ error: "Administrator access has not been claimed yet." });
      return;
    }
    if (!valid) {
      res.status(401).json({ error: "Incorrect administrator passcode." });
      return;
    }
    const adminUser = {
      id: "admin-root",
      name: db.adminConfig.claimedName || "B.H.G Administrator",
      email: db.adminConfig.claimedEmail || "bhgeduconsult7@gmail.com",
      role: "admin",
      gradeLevel: "Administration",
      grantedCourseIds: [],
      subjectAccess: {},
      createdAt: "2026-01-01T00:00:00.000Z"
    };
    const token = signSessionToken(adminUser);
    res.json({ token, user: adminUser });
  });
  const forgotPasswordRateWindowMs = 15 * 60 * 1e3;
  const forgotPasswordMaxAttempts = 5;
  const forgotPasswordRateMap = /* @__PURE__ */ new Map();
  function hashRecoverySecret(secret) {
    return crypto4.createHash("sha256").update(secret).digest("hex");
  }
  function resolveAppBaseUrl(req) {
    const envUrl = (process.env.APP_URL || "").trim().replace(/\/+$/, "");
    if (envUrl && envUrl !== "MY_APP_URL" && /^https?:\/\//i.test(envUrl)) {
      return envUrl;
    }
    const protoHeader = req.headers["x-forwarded-proto"];
    const proto = typeof protoHeader === "string" ? protoHeader.split(",")[0].trim() : req.protocol || "https";
    const hostHeader = req.headers["x-forwarded-host"];
    const host = (typeof hostHeader === "string" ? hostHeader.split(",")[0].trim() : "") || req.get("host") || process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() || process.env.VERCEL_URL?.trim() || "localhost:3000";
    return `${proto}://${host}`;
  }
  function toPublicPasswordReset(rec) {
    const isExpired = !rec.used && Date.now() > new Date(rec.expiresAt).getTime();
    let status;
    if (rec.used) {
      status = "used";
    } else if (isExpired) {
      status = "expired";
    } else if (rec.deliveryMode === "email") {
      status = "email_sent";
    } else if (rec.codeHash) {
      status = "code_issued";
    } else {
      status = "awaiting_admin_code";
    }
    return {
      id: rec.id,
      userId: rec.userId,
      userName: rec.userName,
      email: rec.email,
      role: rec.role,
      deliveryMode: rec.deliveryMode,
      status,
      expiresAt: rec.expiresAt,
      createdAt: rec.createdAt,
      issuedByName: rec.issuedByName
    };
  }
  app2.post("/api/auth/forgot-password", async (req, res) => {
    const email = sanitizeText(req.body?.email, 120).toLowerCase();
    if (!isValidEmail(email)) {
      res.status(400).json({ error: "Please enter a valid email address." });
      return;
    }
    const nowMs = Date.now();
    const recentTimestamps = (forgotPasswordRateMap.get(email) || []).filter(
      (ts) => nowMs - ts < forgotPasswordRateWindowMs
    );
    if (recentTimestamps.length >= forgotPasswordMaxAttempts) {
      forgotPasswordRateMap.set(email, recentTimestamps);
      res.status(429).json({
        error: "Too many password recovery requests for this email. Please wait 15 minutes and try again."
      });
      return;
    }
    recentTimestamps.push(nowMs);
    forgotPasswordRateMap.set(email, recentTimestamps);
    const emailConfigured = isEmailDeliveryConfigured();
    const deliveryMode = emailConfigured ? "email" : "admin_assist";
    const uniformMessage = emailConfigured ? "If an active Student or Teacher account matches that email address, a 6-digit recovery code and reset link have been sent to your email (valid for 15 minutes)." : "Recovery request received. If an active Student or Teacher account matches that email address, B.H.G Administration can provide your 15-minute one-time recovery code.";
    const db = getDb();
    const user = db.users.find(
      (u) => u.email === email && (u.role === "student" || u.role === "instructor")
    );
    if (user) {
      for (const existing of db.passwordResets) {
        if (existing.userId === user.id && !existing.used) {
          existing.used = true;
        }
      }
      const nowIso = new Date(nowMs).toISOString();
      if (emailConfigured) {
        const rawCode = String(crypto4.randomInt(1e5, 1e6));
        const rawToken = crypto4.randomBytes(32).toString("hex");
        const expiresAt = new Date(nowMs + 15 * 60 * 1e3).toISOString();
        const record = {
          id: `pwr_${crypto4.randomUUID()}`,
          userId: user.id,
          userName: user.name,
          email: user.email,
          role: user.role === "instructor" ? "instructor" : "student",
          deliveryMode: "email",
          tokenHash: hashRecoverySecret(rawToken),
          codeHash: hashRecoverySecret(rawCode),
          expiresAt,
          attempts: 0,
          used: false,
          createdAt: nowIso
        };
        db.passwordResets.unshift(record);
        saveDb(db);
        const tabName = user.role === "instructor" ? "teacher" : "student";
        const resetUrl = `${resolveAppBaseUrl(req)}/login?tab=${tabName}&resetToken=${encodeURIComponent(rawToken)}&email=${encodeURIComponent(user.email)}`;
        const sendResult = await sendPasswordResetEmail({
          toEmail: user.email,
          recipientName: user.name,
          roleLabel: user.role === "instructor" ? "Teacher" : "Student",
          code: rawCode,
          resetUrl
        });
        if (!sendResult.delivered) {
          console.error("[password-reset-mailer]", sendResult.error || "Unknown email failure");
        }
      } else {
        const expiresAt = new Date(nowMs + 30 * 60 * 1e3).toISOString();
        const record = {
          id: `pwr_${crypto4.randomUUID()}`,
          userId: user.id,
          userName: user.name,
          email: user.email,
          role: user.role === "instructor" ? "instructor" : "student",
          deliveryMode: "admin_assist",
          expiresAt,
          attempts: 0,
          used: false,
          createdAt: nowIso
        };
        db.passwordResets.unshift(record);
        saveDb(db);
      }
    }
    res.json({
      ok: true,
      deliveryMode,
      message: uniformMessage
    });
  });
  app2.post("/api/auth/reset-password", (req, res) => {
    const email = sanitizeText(req.body?.email, 120).toLowerCase();
    const code = sanitizeText(req.body?.code, 16).replace(/\s+/g, "");
    const token = sanitizeText(req.body?.token, 160);
    const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";
    if (!checkRateLimit(`reset-pw:${getClientIp(req)}:${email || "unknown"}`, 15, 15 * 60 * 1e3)) {
      res.status(429).json({ error: "Too many password reset attempts. Please wait 15 minutes and try again." });
      return;
    }
    if (!isValidEmail(email)) {
      res.status(400).json({ error: "Please enter a valid email address." });
      return;
    }
    if (!code && !token) {
      res.status(400).json({ error: "Enter your 6-digit recovery code or use your email reset link." });
      return;
    }
    if (code && !/^\d{6}$/.test(code)) {
      res.status(400).json({ error: "Recovery code must be a 6-digit number." });
      return;
    }
    if (newPassword.length < 6 || newPassword.length > 100) {
      res.status(400).json({ error: "New password must be between 6 and 100 characters." });
      return;
    }
    const db = getDb();
    const user = db.users.find(
      (u) => u.email === email && (u.role === "student" || u.role === "instructor")
    );
    const nowMs = Date.now();
    const record = user ? db.passwordResets.find(
      (r) => r.userId === user.id && !r.used && new Date(r.expiresAt).getTime() > nowMs && Boolean(r.codeHash || r.tokenHash)
    ) : void 0;
    if (!user || !record) {
      res.status(400).json({
        error: "Invalid or expired recovery code. Please request a new password reset."
      });
      return;
    }
    if (record.attempts >= 5) {
      record.used = true;
      saveDb(db);
      res.status(429).json({
        error: "Too many incorrect recovery attempts. Please request a new recovery code."
      });
      return;
    }
    let matched = false;
    if (token && record.tokenHash) {
      matched = safeCompareStrings(hashRecoverySecret(token), record.tokenHash);
    } else if (code && record.codeHash) {
      matched = safeCompareStrings(hashRecoverySecret(code), record.codeHash);
    }
    if (!matched) {
      record.attempts += 1;
      if (record.attempts >= 5) {
        record.used = true;
      }
      saveDb(db);
      res.status(400).json({
        error: record.attempts >= 5 ? "Maximum attempts reached for this code. Please request a new recovery code." : "Invalid recovery code or link. Please check and try again."
      });
      return;
    }
    const { hash, salt } = hashPassword(newPassword);
    user.passwordHash = hash;
    user.salt = salt;
    for (const r of db.passwordResets) {
      if (r.userId === user.id && !r.used) {
        r.used = true;
      }
    }
    saveDb(db);
    res.json({
      ok: true,
      role: user.role === "instructor" ? "instructor" : "student",
      message: "Your password has been reset successfully. You can now sign in with your new password."
    });
  });
  app2.get("/api/courses", (req, res) => {
    const db = getDb();
    const session = extractBearer(req);
    const isStaff = isVerifiedStaffSession(db, session);
    const studentTrack = getStudentTrackForSession(db, session);
    const level = sanitizeText(req.query.level, 40);
    const category = sanitizeText(req.query.category, 20);
    const programme = sanitizeText(req.query.programme, 30);
    const q = sanitizeText(req.query.q, 80).toLowerCase();
    let list = db.courses;
    if (studentTrack) {
      list = list.filter((c) => c.level === studentTrack);
    } else if (level && level !== "All") {
      list = list.filter((c) => c.level === level);
    }
    if (category === "core" || category === "elective") {
      list = list.filter((c) => getCourseCategory(c) === category);
    }
    if (programme && programme !== "All") {
      list = list.filter((c) => !c.shsProgramme || c.shsProgramme === programme);
    }
    if (q) {
      list = list.filter(
        (c) => (c.title || "").toLowerCase().includes(q) || (c.subject || "").toLowerCase().includes(q) || (c.subtitle || "").toLowerCase().includes(q)
      );
    }
    res.json({
      courses: list.map((c) => sanitizeCourseForViewer(c, hasCourseAccess(db, session, c.id), isStaff))
    });
  });
  app2.get("/api/courses/:courseId", (req, res) => {
    const db = getDb();
    const course = db.courses.find((c) => c.id === req.params.courseId);
    if (!course) {
      res.status(404).json({ error: "Course not found." });
      return;
    }
    const session = extractBearer(req);
    const studentTrack = getStudentTrackForSession(db, session);
    if (studentTrack && course.level !== studentTrack) {
      res.status(403).json({
        error: `Track restricted: Your student account is registered for ${studentTrack}. You cannot access ${course.level} subjects.`
      });
      return;
    }
    const isStaff = isVerifiedStaffSession(db, session);
    const allowed = hasCourseAccess(db, session, course.id);
    res.json({ course: sanitizeCourseForViewer(course, allowed, isStaff) });
  });
  app2.post("/api/courses", requireVerifiedStaff, (req, res) => {
    const title = sanitizeText(req.body?.title, 120);
    const subtitle = sanitizeText(req.body?.subtitle, 280);
    const subject = sanitizeText(req.body?.subject, 60);
    const levelRaw = sanitizeText(req.body?.level, 40);
    const level = levelRaw === "Upper Primary" || levelRaw === "SHS / WASSCE" ? levelRaw : "JHS / BECE";
    const categoryRaw = sanitizeText(req.body?.category, 20);
    const category = categoryRaw === "elective" ? "elective" : "core";
    const shsProgRaw = sanitizeText(req.body?.shsProgramme, 30);
    const shsProgramme = level === "SHS / WASSCE" && category === "elective" && SHS_PROGRAMMES.includes(shsProgRaw) ? shsProgRaw : void 0;
    const subjectName = sanitizeText(req.body?.subjectName, 60) || subject;
    const defaultClassForLevel = level === "Upper Primary" ? "Basic 4 \u2013 Basic 6" : level === "JHS / BECE" ? "JHS 1 \u2013 JHS 3" : "SHS 1 \u2013 SHS 3";
    const courseClass = sanitizeText(req.body?.class, 60) || defaultClassForLevel;
    const courseProgramme = sanitizeText(req.body?.programme, 60) || (level === "SHS / WASSCE" ? category === "core" ? "WASSCE Core Subjects" : shsProgramme === "Science" ? "General Science Programme" : `${shsProgramme || "General Arts"} Programme` : level === "JHS / BECE" ? category === "core" ? "JHS Core Subjects" : "JHS Other Subjects" : "Upper Primary Subjects");
    const instructorName = sanitizeText(req.body?.instructorName, 80) || req.authUser.name;
    const instructorCredential = sanitizeText(req.body?.instructorCredential, 140) || "B.H.G Certified Faculty Tutor";
    const durationWeeks = Math.max(1, Math.min(52, Number(req.body?.durationWeeks) || 8));
    const coverKeyRaw = sanitizeText(req.body?.coverKey, 20);
    const coverKey = coverKeyRaw === "science" || coverKeyRaw === "campus" || coverKeyRaw === "virtual" || coverKeyRaw === "english" || coverKeyRaw === "computing" ? coverKeyRaw : "math";
    if (title.length < 3 || subject.length < 2) {
      res.status(400).json({ error: "Course title and subject are required." });
      return;
    }
    const dbCheck = getDb();
    if (req.authUser.role === "instructor") {
      const teacherRaw = dbCheck.users.find((u) => u.id === req.authUser.userId);
      const teacherUser = teacherRaw ? enrichPublicUser(teacherRaw, dbCheck.courses) : null;
      if (!teacherUser || !isSubjectAssignedToTeacher(
        teacherUser,
        { courseId: "", subjectName: subject, level },
        dbCheck.courses
      )) {
        res.status(403).json({
          error: "You can only create courses for subjects and levels assigned to your verified teacher profile."
        });
        return;
      }
    }
    const slugBase = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
    const id = `${slugBase || "course"}-${crypto4.randomBytes(2).toString("hex")}`;
    const initialLessonTitle = sanitizeText(req.body?.initialLessonTitle, 120) || "1.1 Course Orientation & Core Concepts";
    const initialLessonSummary = sanitizeText(req.body?.initialLessonSummary, 240) || "Introduction to key syllabus objectives, study expectations, and worked examples.";
    const initialLessonContent = sanitizeText(req.body?.initialLessonContent, 4e3) || "Welcome to this B.H.G Education Consult course. Read through the core principles carefully and use the study notes panel to track your questions.";
    const newCourse = {
      id,
      title,
      subtitle: subtitle || `Structured ${level} curriculum mastery in ${subject}.`,
      subject,
      subjectName,
      level,
      class: courseClass,
      category,
      programme: courseProgramme,
      shsProgramme,
      instructorName,
      instructorCredential,
      durationWeeks,
      coverKey,
      outcomes: [
        `Master essential ${subject} concepts aligned to the ${level} syllabus`,
        "Apply structured worked examples to timed exam-style problems"
      ],
      modules: [
        {
          id: `${id}-mod-1`,
          title: "Module 1: Core Foundations",
          description: `Foundational lessons and guided practice in ${subject}.`,
          lessons: [
            {
              id: `${id}-les-1`,
              title: initialLessonTitle,
              type: "video_lesson",
              durationMinutes: 25,
              isFreePreview: true,
              summary: initialLessonSummary,
              contentMarkdown: initialLessonContent.split("\n").filter(Boolean)
            }
          ]
        }
      ],
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    const db = getDb();
    db.courses.unshift(newCourse);
    saveDb(db);
    res.status(201).json({ course: newCourse });
  });
  app2.post("/api/courses/:courseId/modules/:moduleId/lessons", requireVerifiedStaff, (req, res) => {
    const db = getDb();
    const course = db.courses.find((c) => c.id === req.params.courseId);
    if (!course) {
      res.status(404).json({ error: "Course not found." });
      return;
    }
    if (req.authUser.role === "instructor") {
      const teacherRaw = db.users.find((u) => u.id === req.authUser.userId);
      const teacherUser = teacherRaw ? enrichPublicUser(teacherRaw, db.courses) : null;
      if (!teacherUser || !isSubjectAssignedToTeacher(
        teacherUser,
        { courseId: course.id, subjectName: course.subjectName || course.subject, level: course.level },
        db.courses
      )) {
        res.status(403).json({
          error: "You can only publish lessons for courses and subjects assigned to your verified teacher profile."
        });
        return;
      }
    }
    const mod = course.modules.find((m) => m.id === req.params.moduleId);
    if (!mod) {
      res.status(404).json({ error: "Module not found." });
      return;
    }
    const title = sanitizeText(req.body?.title, 120);
    const typeRaw = sanitizeText(req.body?.type, 20);
    const type = typeRaw === "reading" || typeRaw === "quiz" || typeRaw === "assignment" ? typeRaw : "video_lesson";
    const summary = sanitizeText(req.body?.summary, 280);
    const bodyText = sanitizeText(req.body?.content, 5e3);
    const durationMinutes = Math.max(5, Math.min(180, Number(req.body?.durationMinutes) || 20));
    if (title.length < 3) {
      res.status(400).json({ error: "Lesson title is required." });
      return;
    }
    const newLesson = {
      id: `les_${crypto4.randomBytes(4).toString("hex")}`,
      title,
      type,
      durationMinutes,
      summary: summary || "Guided lesson and practice.",
      contentMarkdown: bodyText ? bodyText.split("\n").filter(Boolean) : ["Review the lesson notes carefully."],
      assignmentPrompt: type === "assignment" ? sanitizeText(req.body?.assignmentPrompt, 1e3) || bodyText : void 0,
      quizQuestions: type === "quiz" && Array.isArray(req.body?.quizQuestions) ? req.body.quizQuestions.slice(0, 25).map((q, idx) => ({
        id: `q_${crypto4.randomBytes(3).toString("hex")}_${idx}`,
        prompt: sanitizeText(q.prompt, 400),
        options: Array.isArray(q.options) ? q.options.slice(0, 4).map((o) => sanitizeText(o, 200)) : [],
        correctIndex: Math.max(0, Math.min(3, Number(q.correctIndex) || 0)),
        explanation: sanitizeText(q.explanation, 400) || "Verified by B.H.G Faculty."
      })) : void 0
    };
    mod.lessons.push(newLesson);
    saveDb(db);
    res.status(201).json({ lesson: newLesson, course });
  });
  app2.get("/api/enrollments", requireAuth, (req, res) => {
    const db = getDb();
    const list = db.enrollments.filter((e) => e.userId === req.authUser.userId);
    res.json({ enrollments: list });
  });
  app2.post("/api/enrollments", requireAuth, (req, res) => {
    const courseId = sanitizeText(req.body?.courseId, 80);
    const db = getDb();
    const course = db.courses.find((c) => c.id === courseId);
    if (!course) {
      res.status(404).json({ error: "Course not found." });
      return;
    }
    if (!hasCourseAccess(db, req.authUser, courseId)) {
      res.status(403).json({
        error: "Monthly tuition package access required. Select a package to pay and await Administration approval."
      });
      return;
    }
    const existing = db.enrollments.find((e) => e.userId === req.authUser.userId && e.courseId === courseId);
    if (existing) {
      res.json({ enrollment: existing });
      return;
    }
    const enrollment = {
      id: `enr_${crypto4.randomUUID()}`,
      userId: req.authUser.userId,
      courseId,
      enrolledAt: (/* @__PURE__ */ new Date()).toISOString(),
      completedLessonIds: [],
      quizScores: {},
      notesByLesson: {}
    };
    db.enrollments.push(enrollment);
    saveDb(db);
    res.status(201).json({ enrollment });
  });
  app2.post("/api/enrollments/:courseId/complete-lesson", requireAuth, (req, res) => {
    const courseId = paramStr(req.params.courseId);
    const lessonId = sanitizeText(req.body?.lessonId, 80);
    const db = getDb();
    const course = db.courses.find((c) => c.id === courseId);
    if (!course) {
      res.status(404).json({ error: "Course not found." });
      return;
    }
    if (!hasCourseAccess(db, req.authUser, courseId)) {
      res.status(403).json({ error: "Monthly tuition package access required to track course progress." });
      return;
    }
    const allIds = getAllLessonIds(course);
    if (!allIds.includes(lessonId)) {
      res.status(400).json({ error: "Lesson does not belong to this course." });
      return;
    }
    let enrollment = db.enrollments.find((e) => e.userId === req.authUser.userId && e.courseId === courseId);
    if (!enrollment) {
      enrollment = {
        id: `enr_${crypto4.randomUUID()}`,
        userId: req.authUser.userId,
        courseId,
        enrolledAt: (/* @__PURE__ */ new Date()).toISOString(),
        completedLessonIds: [],
        quizScores: {},
        notesByLesson: {}
      };
      db.enrollments.push(enrollment);
    }
    if (!enrollment.completedLessonIds.includes(lessonId)) {
      enrollment.completedLessonIds.push(lessonId);
    }
    if (allIds.length > 0 && allIds.every((id) => enrollment.completedLessonIds.includes(id))) {
      if (!enrollment.certificateId) {
        enrollment.certificateId = `BHG-CERT-${crypto4.randomBytes(3).toString("hex").toUpperCase()}`;
        enrollment.completedAt = (/* @__PURE__ */ new Date()).toISOString();
      }
    }
    saveDb(db);
    res.json({ enrollment });
  });
  app2.put("/api/enrollments/:courseId/notes", requireAuth, (req, res) => {
    const courseId = paramStr(req.params.courseId);
    const lessonId = sanitizeText(req.body?.lessonId, 80);
    const note = sanitizeText(req.body?.note, 4e3);
    const db = getDb();
    if (!hasCourseAccess(db, req.authUser, courseId)) {
      res.status(403).json({ error: "Monthly tuition package access required to save study notes." });
      return;
    }
    const enrollment = db.enrollments.find((e) => e.userId === req.authUser.userId && e.courseId === courseId);
    if (!enrollment) {
      res.status(404).json({ error: "Please enroll in this course before saving study notes." });
      return;
    }
    enrollment.notesByLesson[lessonId] = note;
    saveDb(db);
    res.json({ enrollment });
  });
  app2.post("/api/courses/:courseId/lessons/:lessonId/quiz", requireAuth, (req, res) => {
    const courseId = paramStr(req.params.courseId);
    const lessonId = paramStr(req.params.lessonId);
    const answers = req.body?.answers;
    if (!answers || typeof answers !== "object") {
      res.status(400).json({ error: "Quiz answers are required." });
      return;
    }
    const db = getDb();
    const course = db.courses.find((c) => c.id === courseId);
    if (!course) {
      res.status(404).json({ error: "Course not found." });
      return;
    }
    if (!hasCourseAccess(db, req.authUser, courseId)) {
      res.status(403).json({ error: "Monthly tuition package access required to submit graded quizzes." });
      return;
    }
    const lesson = course.modules.flatMap((m) => m.lessons).find((l) => l.id === lessonId);
    if (!lesson || !lesson.quizQuestions || lesson.quizQuestions.length === 0) {
      res.status(404).json({ error: "Quiz not found for this lesson." });
      return;
    }
    let enrollment = db.enrollments.find((e) => e.userId === req.authUser.userId && e.courseId === courseId);
    if (!enrollment) {
      enrollment = {
        id: `enr_${crypto4.randomUUID()}`,
        userId: req.authUser.userId,
        courseId,
        enrolledAt: (/* @__PURE__ */ new Date()).toISOString(),
        completedLessonIds: [],
        quizScores: {},
        notesByLesson: {}
      };
      db.enrollments.push(enrollment);
    }
    let correctCount = 0;
    const breakdown = lesson.quizQuestions.map((q) => {
      const selectedIndex = Number(answers[q.id]);
      const isCorrect = selectedIndex === q.correctIndex;
      if (isCorrect) correctCount += 1;
      return {
        questionId: q.id,
        selectedIndex: Number.isFinite(selectedIndex) ? selectedIndex : -1,
        correctIndex: q.correctIndex,
        isCorrect,
        explanation: q.explanation
      };
    });
    const total = lesson.quizQuestions.length;
    const percentage = Math.round(correctCount / total * 100);
    const prev = enrollment.quizScores[lessonId];
    const nextAttempts = (prev?.attempts || 0) + 1;
    enrollment.quizScores[lessonId] = {
      score: prev ? Math.max(prev.score, correctCount) : correctCount,
      total,
      percentage: prev ? Math.max(prev.percentage, percentage) : percentage,
      attempts: nextAttempts,
      lastAttemptAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    if (percentage >= 50 && !enrollment.completedLessonIds.includes(lessonId)) {
      enrollment.completedLessonIds.push(lessonId);
    }
    const allIds = getAllLessonIds(course);
    if (allIds.length > 0 && allIds.every((id) => enrollment.completedLessonIds.includes(id))) {
      if (!enrollment.certificateId) {
        enrollment.certificateId = `BHG-CERT-${crypto4.randomBytes(3).toString("hex").toUpperCase()}`;
        enrollment.completedAt = (/* @__PURE__ */ new Date()).toISOString();
      }
    }
    saveDb(db);
    res.json({
      score: correctCount,
      total,
      percentage,
      passed: percentage >= 50,
      breakdown,
      enrollment
    });
  });
  app2.get("/api/assignments", requireAuth, (req, res) => {
    const db = getDb();
    const session = req.authUser;
    if (session.role === "admin") {
      res.json({ assignments: db.assignments });
      return;
    }
    if (session.role === "instructor") {
      const rejection = getTeacherAccessRejectionReason(db, session);
      if (rejection) {
        res.status(403).json({ error: rejection });
        return;
      }
      const teacherRaw = db.users.find((u) => u.id === session.userId);
      const teacherUser = teacherRaw ? enrichPublicUser(teacherRaw, db.courses) : null;
      const filtered = db.assignments.filter((a) => {
        const course = db.courses.find((c) => c.id === a.courseId);
        return Boolean(
          course && teacherUser && isSubjectAssignedToTeacher(
            teacherUser,
            { courseId: course.id, subjectName: course.subjectName || course.subject, level: course.level },
            db.courses
          )
        );
      });
      res.json({ assignments: filtered });
      return;
    }
    const list = db.assignments.filter((a) => a.userId === session.userId);
    res.json({ assignments: list });
  });
  app2.post("/api/courses/:courseId/lessons/:lessonId/assignment", requireAuth, (req, res) => {
    const courseId = paramStr(req.params.courseId);
    const lessonId = paramStr(req.params.lessonId);
    const submissionText = sanitizeText(req.body?.submissionText, 6e3);
    if (submissionText.length < 10) {
      res.status(400).json({ error: "Please write a complete response (at least 10 characters)." });
      return;
    }
    const db = getDb();
    const course = db.courses.find((c) => c.id === courseId);
    const lesson = course?.modules.flatMap((m) => m.lessons).find((l) => l.id === lessonId);
    if (!course || !lesson) {
      res.status(404).json({ error: "Course or lesson not found." });
      return;
    }
    if (!hasCourseAccess(db, req.authUser, courseId)) {
      res.status(403).json({ error: "Monthly tuition package access required to submit assignments." });
      return;
    }
    let enrollment = db.enrollments.find((e) => e.userId === req.authUser.userId && e.courseId === courseId);
    if (!enrollment) {
      enrollment = {
        id: `enr_${crypto4.randomUUID()}`,
        userId: req.authUser.userId,
        courseId,
        enrolledAt: (/* @__PURE__ */ new Date()).toISOString(),
        completedLessonIds: [],
        quizScores: {},
        notesByLesson: {}
      };
      db.enrollments.push(enrollment);
    }
    const existing = db.assignments.find(
      (a) => a.userId === req.authUser.userId && a.courseId === courseId && a.lessonId === lessonId
    );
    if (existing) {
      existing.submissionText = submissionText;
      existing.submittedAt = (/* @__PURE__ */ new Date()).toISOString();
      existing.status = "submitted";
      if (!enrollment.completedLessonIds.includes(lessonId)) {
        enrollment.completedLessonIds.push(lessonId);
      }
      saveDb(db);
      res.json({ assignment: existing, enrollment });
      return;
    }
    const assignment = {
      id: `asg_${crypto4.randomUUID()}`,
      userId: req.authUser.userId,
      userName: req.authUser.name,
      courseId,
      lessonId,
      courseTitle: course.title,
      lessonTitle: lesson.title,
      submissionText,
      submittedAt: (/* @__PURE__ */ new Date()).toISOString(),
      status: "submitted"
    };
    db.assignments.unshift(assignment);
    if (!enrollment.completedLessonIds.includes(lessonId)) {
      enrollment.completedLessonIds.push(lessonId);
    }
    const allIds = getAllLessonIds(course);
    if (allIds.length > 0 && allIds.every((id) => enrollment.completedLessonIds.includes(id))) {
      if (!enrollment.certificateId) {
        enrollment.certificateId = `BHG-CERT-${crypto4.randomBytes(3).toString("hex").toUpperCase()}`;
        enrollment.completedAt = (/* @__PURE__ */ new Date()).toISOString();
      }
    }
    saveDb(db);
    res.status(201).json({ assignment, enrollment });
  });
  app2.patch("/api/assignments/:assignmentId/grade", requireVerifiedStaff, (req, res) => {
    const gradeNum = Number(req.body?.grade);
    const feedback = sanitizeText(req.body?.feedback, 1e3);
    if (!Number.isFinite(gradeNum) || gradeNum < 0 || gradeNum > 100) {
      res.status(400).json({ error: "Grade must be a number between 0 and 100." });
      return;
    }
    const db = getDb();
    const assignment = db.assignments.find((a) => a.id === req.params.assignmentId);
    if (!assignment) {
      res.status(404).json({ error: "Submission not found." });
      return;
    }
    if (req.authUser.role === "instructor") {
      const course = db.courses.find((c) => c.id === assignment.courseId);
      const teacherRaw = db.users.find((u) => u.id === req.authUser.userId);
      const teacherUser = teacherRaw ? enrichPublicUser(teacherRaw, db.courses) : null;
      if (!course || !teacherUser || !isSubjectAssignedToTeacher(
        teacherUser,
        { courseId: course.id, subjectName: course.subjectName || course.subject, level: course.level },
        db.courses
      )) {
        res.status(403).json({
          error: "You can only grade assignments for subjects assigned to your verified teacher profile."
        });
        return;
      }
    }
    assignment.grade = Math.round(gradeNum);
    assignment.feedback = feedback || "Reviewed by B.H.G Faculty.";
    assignment.status = "graded";
    assignment.gradedAt = (/* @__PURE__ */ new Date()).toISOString();
    saveDb(db);
    res.json({ assignment });
  });
  app2.get("/api/courses/:courseId/lessons/:lessonId/discussions", (req, res) => {
    const db = getDb();
    const list = db.discussions.filter(
      (d) => d.courseId === req.params.courseId && d.lessonId === req.params.lessonId
    );
    res.json({ discussions: list });
  });
  app2.post("/api/courses/:courseId/lessons/:lessonId/discussions", requireAuth, (req, res) => {
    const message = sanitizeText(req.body?.message, 1200);
    if (message.length < 2) {
      res.status(400).json({ error: "Please write a question or comment." });
      return;
    }
    const db = getDb();
    const course = db.courses.find((c) => c.id === req.params.courseId);
    if (!course) {
      res.status(404).json({ error: "Course not found." });
      return;
    }
    const lesson = course.modules.flatMap((m) => m.lessons).find((l) => l.id === req.params.lessonId);
    if (!lesson) {
      res.status(404).json({ error: "Lesson not found." });
      return;
    }
    if (req.authUser.role === "student") {
      const studentTrack = getStudentTrackForSession(db, req.authUser);
      if (studentTrack && course.level !== studentTrack) {
        res.status(403).json({
          error: `Track restricted: You can only post discussions in your ${studentTrack} track.`
        });
        return;
      }
      if (!lesson.isFreePreview && !hasCourseAccess(db, req.authUser, course.id)) {
        res.status(403).json({
          error: "Subject access required before posting discussions in locked lessons."
        });
        return;
      }
    }
    const courseId = paramStr(req.params.courseId);
    const lessonId = paramStr(req.params.lessonId);
    const entry = {
      id: `disc_${crypto4.randomUUID()}`,
      courseId,
      lessonId,
      userId: req.authUser.userId,
      userName: req.authUser.name,
      userRole: req.authUser.role,
      message,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    db.discussions.push(entry);
    saveDb(db);
    res.status(201).json({ discussion: entry });
  });
  app2.get("/api/live-sessions", (req, res) => {
    const db = getDb();
    const session = extractBearer(req);
    const studentTrack = getStudentTrackForSession(db, session);
    const list = studentTrack ? db.liveSessions.filter((s) => s.level === studentTrack) : db.liveSessions;
    res.json({ sessions: list });
  });
  app2.post("/api/live-sessions", requireVerifiedStaff, (req, res) => {
    const title = sanitizeText(req.body?.title, 140);
    const subject = sanitizeText(req.body?.subject, 60);
    const levelRaw = sanitizeText(req.body?.level, 40);
    const level = levelRaw === "Upper Primary" || levelRaw === "SHS / WASSCE" ? levelRaw : "JHS / BECE";
    const scheduledDate = sanitizeText(req.body?.scheduledDate, 40) || "Upcoming";
    const scheduledTime = sanitizeText(req.body?.scheduledTime, 40) || "17:00 GMT";
    const durationMinutes = Math.max(15, Math.min(180, Number(req.body?.durationMinutes) || 60));
    const description = sanitizeText(req.body?.description, 400);
    if (title.length < 3 || subject.length < 2) {
      res.status(400).json({ error: "Session title and subject are required." });
      return;
    }
    const db = getDb();
    if (req.authUser.role === "instructor") {
      const teacherRaw = db.users.find((u) => u.id === req.authUser.userId);
      const teacherUser = teacherRaw ? enrichPublicUser(teacherRaw, db.courses) : null;
      if (!teacherUser || !isSubjectAssignedToTeacher(
        teacherUser,
        { courseId: "", subjectName: subject, level },
        db.courses
      )) {
        res.status(403).json({
          error: "You can only schedule live sessions for subjects assigned to your verified teacher profile."
        });
        return;
      }
    }
    const session = {
      id: `live_${crypto4.randomBytes(4).toString("hex")}`,
      title,
      subject,
      level,
      instructorName: sanitizeText(req.body?.instructorName, 80) || req.authUser.name,
      scheduledDate,
      scheduledTime,
      durationMinutes,
      status: req.body?.status === "live" ? "live" : "scheduled",
      description: description || "Interactive live tuition session with whiteboard and Q&A.",
      agenda: ["Concept walkthrough on live whiteboard", "Worked exam examples", "Student Q&A"]
    };
    db.liveSessions.unshift(session);
    saveDb(db);
    res.status(201).json({ session });
  });
  app2.patch("/api/live-sessions/:sessionId/status", requireVerifiedStaff, (req, res) => {
    const statusRaw = sanitizeText(req.body?.status, 20);
    if (statusRaw !== "live" && statusRaw !== "scheduled" && statusRaw !== "recorded") {
      res.status(400).json({ error: "Invalid session status." });
      return;
    }
    const db = getDb();
    const session = db.liveSessions.find((s) => s.id === req.params.sessionId);
    if (!session) {
      res.status(404).json({ error: "Live session not found." });
      return;
    }
    if (req.authUser.role === "instructor") {
      const teacherRaw = db.users.find((u) => u.id === req.authUser.userId);
      const teacherUser = teacherRaw ? enrichPublicUser(teacherRaw, db.courses) : null;
      if (!teacherUser || !isSubjectAssignedToTeacher(
        teacherUser,
        { courseId: "", subjectName: session.subject, level: session.level },
        db.courses
      )) {
        res.status(403).json({
          error: "You can only manage live sessions for subjects assigned to your verified teacher profile."
        });
        return;
      }
    }
    session.status = statusRaw;
    if (statusRaw === "recorded" && !session.replaySummary) {
      session.replaySummary = sanitizeText(req.body?.replaySummary, 500) || "Session recording archived for revision.";
    }
    saveDb(db);
    res.json({ session });
  });
  app2.get("/api/live-sessions/:sessionId/messages", (req, res) => {
    const db = getDb();
    const messages = db.liveMessages.filter((m) => m.sessionId === req.params.sessionId);
    res.json({ messages });
  });
  app2.post("/api/live-sessions/:sessionId/messages", requireAuth, (req, res) => {
    const text = sanitizeText(req.body?.text, 800);
    const kindRaw = sanitizeText(req.body?.kind, 20);
    const kind = kindRaw === "question" || kindRaw === "hand_raise" ? kindRaw : "message";
    if (kind !== "hand_raise" && text.length < 1) {
      res.status(400).json({ error: "Message text is required." });
      return;
    }
    const db = getDb();
    const session = db.liveSessions.find((s) => s.id === req.params.sessionId);
    if (!session) {
      res.status(404).json({ error: "Live session not found." });
      return;
    }
    if (req.authUser.role === "student") {
      const studentTrack = getStudentTrackForSession(db, req.authUser);
      if (studentTrack && session.level !== studentTrack) {
        res.status(403).json({
          error: `Track restricted: This live session is for ${session.level}.`
        });
        return;
      }
    }
    const sessionId = paramStr(req.params.sessionId);
    const msg = {
      id: `lmsg_${crypto4.randomUUID()}`,
      sessionId,
      userId: req.authUser.userId,
      userName: req.authUser.name,
      userRole: req.authUser.role,
      kind,
      text: kind === "hand_raise" && !text ? "Raised hand to ask a live question." : text,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    db.liveMessages.push(msg);
    saveDb(db);
    res.status(201).json({ message: msg });
  });
  function findCoursesForRoutineSlot(courses, slot) {
    const trackCourses = courses.filter((c) => c.level === slot.track);
    const subj = slot.subject.toLowerCase();
    if (subj.includes("all track") || subj.includes("past question") || subj.includes("paper 2") || subj.includes("core foundations")) {
      return trackCourses;
    }
    const matched = trackCourses.filter((c) => {
      const cSubj = c.subject.toLowerCase();
      const cat = getCourseCategory(c);
      if (subj.includes("elective") && cat === "elective") {
        if (subj.includes("mathematics") && !cSubj.includes("math")) return false;
        if (subj.includes("science") || subj.includes("business") || subj.includes("arts")) {
          return true;
        }
        return true;
      }
      if (cSubj === subj || subj.includes(cSubj) || cSubj.includes(subj)) {
        return true;
      }
      const keywords = ["math", "english", "science", "social", "computing", "ict", "physics", "chemistry", "accounting", "government"];
      return keywords.some((kw) => subj.includes(kw) && cSubj.includes(kw));
    });
    return matched.length > 0 ? matched : trackCourses.slice(0, 1);
  }
  app2.get("/api/routine", requireAuth, (req, res) => {
    const trackFilter = sanitizeText(req.query.track, 40);
    const db = getDb();
    const caller = req.authUser;
    if (caller.role === "instructor") {
      const rejection = getTeacherAccessRejectionReason(db, caller);
      if (rejection) {
        res.status(403).json({ error: rejection });
        return;
      }
    }
    let slots = db.routineSlots;
    const isAdmin = caller.role === "admin";
    const isVerifiedTeacher = caller.role === "instructor";
    const student = caller.role === "student" ? db.users.find((u) => u.id === caller.userId) : void 0;
    if (student) {
      const studentTrack = resolveUserTrack(student.gradeLevel);
      slots = slots.filter((s) => s.track === studentTrack);
    } else if (isVerifiedTeacher) {
      const teacherRaw = db.users.find((u) => u.id === caller.userId);
      const teacherUser = teacherRaw ? enrichPublicUser(teacherRaw, db.courses) : null;
      if (!teacherUser) {
        res.status(403).json({ error: "Teacher profile not found." });
        return;
      }
      slots = slots.filter(
        (s) => isSubjectAssignedToTeacher(
          teacherUser,
          { courseId: "", subjectName: s.subject, level: s.track },
          db.courses
        )
      );
      if (trackFilter && trackFilter !== "All") {
        slots = slots.filter((s) => s.track === trackFilter);
      }
    } else if (trackFilter && trackFilter !== "All") {
      slots = slots.filter((s) => s.track === trackFilter);
    }
    const grantedSet = new Set(Array.isArray(student?.grantedCourseIds) ? student.grantedCourseIds : []);
    const enrolledSet = new Set(
      student ? db.enrollments.filter((e) => e.userId === student.id).map((e) => e.courseId) : []
    );
    const sanitizedSlots = slots.map((slot) => {
      if (isAdmin || isVerifiedTeacher) {
        return slot;
      }
      const slotCourses = findCoursesForRoutineSlot(db.courses, slot);
      const studentAllowed = Boolean(student) && slotCourses.some((c) => grantedSet.has(c.id) || enrolledSet.has(c.id));
      if (studentAllowed) {
        return slot;
      }
      const {
        classroomId: _cid,
        classroomJoinPath: _cjp,
        classroomScheduledAt: _csa,
        ...publicSlot
      } = slot;
      return publicSlot;
    });
    res.json({ routineSlots: sanitizedSlots });
  });
  app2.post("/api/routine", requireVerifiedStaff, (req, res) => {
    const validDays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const validActivities = [
      "LMS Lesson & Slides",
      "LMS Graded Quiz",
      "LMS Assignment",
      "Live Whiteboard Class",
      "LMS Past Paper Clinic"
    ];
    const dayRaw = sanitizeText(req.body?.day, 20);
    const activityRaw = sanitizeText(req.body?.activityType, 40);
    const trackRaw = sanitizeText(req.body?.track, 30);
    const timeSlot = sanitizeText(req.body?.timeSlot, 40);
    const subject = sanitizeText(req.body?.subject, 60);
    const title = sanitizeText(req.body?.title, 160);
    const lmsPath = sanitizeText(req.body?.lmsPath, 60) || "/courses";
    const instructorName = sanitizeText(req.body?.instructorName, 80) || req.authUser.name;
    if (!validDays.includes(dayRaw) || !subject || !title || !timeSlot) {
      res.status(400).json({ error: "Day, time slot, subject, and title are required." });
      return;
    }
    const track = trackRaw === "Upper Primary" || trackRaw === "SHS / WASSCE" ? trackRaw : "JHS / BECE";
    const activityType = validActivities.includes(activityRaw) ? activityRaw : "LMS Lesson & Slides";
    const db = getDb();
    if (req.authUser.role === "instructor") {
      const teacherRaw = db.users.find((u) => u.id === req.authUser.userId);
      const teacherUser = teacherRaw ? enrichPublicUser(teacherRaw, db.courses) : null;
      if (!teacherUser || !isSubjectAssignedToTeacher(
        teacherUser,
        { courseId: "", subjectName: subject, level: track },
        db.courses
      )) {
        res.status(403).json({
          error: "You can only add routine slots for subjects assigned to your verified teacher profile."
        });
        return;
      }
    }
    const slot = {
      id: `rtn_${crypto4.randomUUID()}`,
      day: dayRaw,
      timeSlot,
      track,
      subject,
      activityType,
      title,
      lmsPath: lmsPath.startsWith("/") ? lmsPath : "/courses",
      instructorName
    };
    db.routineSlots.push(slot);
    saveDb(db);
    res.status(201).json({ routineSlot: slot });
  });
  app2.delete("/api/routine/:slotId", requireVerifiedStaff, (req, res) => {
    const db = getDb();
    const targetSlot = db.routineSlots.find((s) => s.id === req.params.slotId);
    if (!targetSlot) {
      res.status(404).json({ error: "Routine slot not found." });
      return;
    }
    if (req.authUser.role === "instructor") {
      const teacherRaw = db.users.find((u) => u.id === req.authUser.userId);
      const teacherUser = teacherRaw ? enrichPublicUser(teacherRaw, db.courses) : null;
      if (!teacherUser || !isSubjectAssignedToTeacher(
        teacherUser,
        { courseId: "", subjectName: targetSlot.subject, level: targetSlot.track },
        db.courses
      )) {
        res.status(403).json({
          error: "You can only manage routine slots for subjects assigned to your verified teacher profile."
        });
        return;
      }
    }
    db.routineSlots = db.routineSlots.filter((s) => s.id !== req.params.slotId);
    saveDb(db);
    res.json({ ok: true });
  });
  app2.post("/api/admissions", (req, res) => {
    const typeRaw = sanitizeText(req.body?.type, 30);
    if (typeRaw !== "bece" && typeRaw !== "home-tuition" && typeRaw !== "online-tuition") {
      res.status(400).json({ error: "Invalid application type." });
      return;
    }
    const type = typeRaw;
    const applicantName = sanitizeText(req.body?.applicantName, 100);
    if (applicantName.length < 2) {
      res.status(400).json({ error: "Applicant full name is required." });
      return;
    }
    const session = extractBearer(req);
    const prefix = type === "bece" ? "BECE" : type === "home-tuition" ? "HOME" : "ONLN";
    const referenceCode = `BHG-${prefix}-${crypto4.randomInt(1e3, 9999)}`;
    const record = {
      id: `adm_${crypto4.randomUUID()}`,
      referenceCode,
      type,
      userId: session?.userId,
      applicantName,
      contactEmail: sanitizeText(req.body?.contactEmail, 120).toLowerCase() || session?.email || void 0,
      contactPhone: sanitizeText(req.body?.contactPhone, 40) || void 0,
      gender: sanitizeText(req.body?.gender, 20) || void 0,
      gradeLevel: sanitizeText(req.body?.gradeLevel, 60) || void 0,
      schoolName: sanitizeText(req.body?.schoolName, 120) || void 0,
      location: sanitizeText(req.body?.location, 120) || void 0,
      teacherGenderPreference: sanitizeText(req.body?.teacherGenderPreference, 30) || void 0,
      subjectCount: req.body?.subjectCount ? Math.max(1, Math.min(15, Number(req.body.subjectCount))) : void 0,
      subjects: Array.isArray(req.body?.subjects) ? req.body.subjects.slice(0, 15).map((s) => sanitizeText(s, 60)).filter(Boolean) : void 0,
      notes: sanitizeText(req.body?.notes, 1e3) || void 0,
      status: "pending_review",
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    const db = getDb();
    db.admissions.unshift(record);
    saveDb(db);
    res.status(201).json({ admission: record });
  });
  app2.get("/api/admissions/mine", requireAuth, (req, res) => {
    const db = getDb();
    const list = db.admissions.filter(
      (a) => a.userId === req.authUser.userId || a.contactEmail && a.contactEmail === req.authUser.email
    );
    res.json({ admissions: list });
  });
  app2.get("/api/admissions", requireAdmin, (_req, res) => {
    const db = getDb();
    res.json({ admissions: db.admissions });
  });
  app2.patch("/api/admissions/:admissionId", requireAdmin, (req, res) => {
    const statusRaw = sanitizeText(req.body?.status, 30);
    const validStatuses = ["pending_review", "approved", "tutor_assigned", "enrolled"];
    if (!validStatuses.includes(statusRaw)) {
      res.status(400).json({ error: "Invalid status value." });
      return;
    }
    const db = getDb();
    const record = db.admissions.find((a) => a.id === req.params.admissionId);
    if (!record) {
      res.status(404).json({ error: "Application not found." });
      return;
    }
    record.status = statusRaw;
    if (typeof req.body?.adminNote === "string") {
      record.adminNote = sanitizeText(req.body.adminNote, 400);
    }
    record.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    saveDb(db);
    res.json({ admission: record });
  });
  app2.get("/api/exam-dates", (req, res) => {
    const db = getDb();
    const track = sanitizeText(req.query.track, 40);
    let list = [...db.examDates];
    if (track && track !== "All") {
      list = list.filter((e) => e.track === track || e.track === "All Tracks");
    }
    list.sort((a, b) => new Date(a.examDate).getTime() - new Date(b.examDate).getTime());
    res.json({ examDates: list });
  });
  app2.post("/api/exam-dates", requireAdmin, (req, res) => {
    const title = sanitizeText(req.body?.title, 120);
    const trackRaw = sanitizeText(req.body?.track, 40);
    const track = trackRaw === "Upper Primary" || trackRaw === "JHS / BECE" || trackRaw === "SHS / WASSCE" || trackRaw === "All Tracks" ? trackRaw : "JHS / BECE";
    const rawDate = sanitizeText(req.body?.examDate, 60);
    const parsedTime = Date.parse(rawDate);
    if (title.length < 3 || Number.isNaN(parsedTime)) {
      res.status(400).json({ error: "Valid exam title and target date are required." });
      return;
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const entry = {
      id: `exam_${crypto4.randomBytes(4).toString("hex")}`,
      title,
      track,
      examDate: new Date(parsedTime).toISOString(),
      notes: sanitizeText(req.body?.notes, 240) || void 0,
      createdAt: now,
      updatedAt: now
    };
    const db = getDb();
    db.examDates.push(entry);
    saveDb(db);
    res.status(201).json({ examDate: entry });
  });
  app2.patch("/api/exam-dates/:examId", requireAdmin, (req, res) => {
    const db = getDb();
    const entry = db.examDates.find((e) => e.id === req.params.examId);
    if (!entry) {
      res.status(404).json({ error: "Exam date not found." });
      return;
    }
    if (typeof req.body?.title === "string") {
      const title = sanitizeText(req.body.title, 120);
      if (title.length >= 3) entry.title = title;
    }
    if (typeof req.body?.track === "string") {
      const trackRaw = sanitizeText(req.body.track, 40);
      if (trackRaw === "Upper Primary" || trackRaw === "JHS / BECE" || trackRaw === "SHS / WASSCE" || trackRaw === "All Tracks") {
        entry.track = trackRaw;
      }
    }
    if (typeof req.body?.examDate === "string") {
      const parsedTime = Date.parse(req.body.examDate);
      if (!Number.isNaN(parsedTime)) {
        entry.examDate = new Date(parsedTime).toISOString();
      } else {
        res.status(400).json({ error: "Invalid date format." });
        return;
      }
    }
    if (typeof req.body?.notes === "string") {
      entry.notes = sanitizeText(req.body.notes, 240) || void 0;
    }
    entry.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    saveDb(db);
    res.json({ examDate: entry });
  });
  app2.delete("/api/exam-dates/:examId", requireAdmin, (req, res) => {
    const db = getDb();
    const before = db.examDates.length;
    db.examDates = db.examDates.filter((e) => e.id !== req.params.examId);
    if (db.examDates.length === before) {
      res.status(404).json({ error: "Exam date not found." });
      return;
    }
    saveDb(db);
    res.json({ ok: true });
  });
  app2.post("/api/subject-access/request", requireAuth, (_req, res) => {
    res.status(410).json({
      error: "Individual subject payments are not accepted. Please pay through a Monthly Tuition Package."
    });
  });
  app2.get("/api/admin/students", requireAdmin, (_req, res) => {
    const db = getDb();
    const students = db.users.filter((u) => u.role === "student").map(toPublicUser).sort((a, b) => {
      const aPending = Object.values(a.subjectAccess).filter((r) => r.status === "pending").length;
      const bPending = Object.values(b.subjectAccess).filter((r) => r.status === "pending").length;
      if (aPending !== bPending) return bPending - aPending;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
    res.json({ students });
  });
  app2.put("/api/admin/students/:studentId/access", requireAdmin, (req, res) => {
    const courseId = sanitizeText(req.body?.courseId, 80);
    const action = sanitizeText(req.body?.action, 20);
    const paymentReference = sanitizeText(req.body?.paymentReference, 80);
    const amountGhs = sanitizeText(req.body?.amountGhs, 30);
    const note = sanitizeText(req.body?.note, 300);
    if (!courseId || action !== "grant" && action !== "revoke") {
      res.status(400).json({ error: "Valid courseId and action (grant or revoke) are required." });
      return;
    }
    const db = getDb();
    const course = db.courses.find((c) => c.id === courseId);
    if (!course) {
      res.status(404).json({ error: "Subject course not found." });
      return;
    }
    const student = db.users.find((u) => u.id === req.params.studentId);
    if (!student || student.role !== "student") {
      res.status(404).json({ error: "Student account not found." });
      return;
    }
    const studentTrack = resolveUserTrack(student.gradeLevel);
    if (action === "grant" && course.level !== studentTrack) {
      res.status(400).json({
        error: `Track mismatch: ${student.name} is registered for ${studentTrack} (${student.gradeLevel}), so ${course.level} subjects cannot be granted.`
      });
      return;
    }
    if (!Array.isArray(student.grantedCourseIds)) {
      student.grantedCourseIds = [];
    }
    if (!student.subjectAccess || typeof student.subjectAccess !== "object") {
      student.subjectAccess = {};
    }
    const existing = student.subjectAccess[courseId];
    if (action === "grant") {
      if (!student.grantedCourseIds.includes(courseId)) {
        student.grantedCourseIds.push(courseId);
      }
      student.subjectAccess[courseId] = {
        courseId,
        status: "granted",
        paymentReference: paymentReference || existing?.paymentReference || "ADMIN-VERIFIED",
        amountGhs: amountGhs || existing?.amountGhs,
        requestedAt: existing?.requestedAt,
        grantedAt: (/* @__PURE__ */ new Date()).toISOString(),
        grantedBy: req.authUser.name,
        note: note || existing?.note || "Payment verified by Administration"
      };
      const hasEnrollment = db.enrollments.some((e) => e.userId === student.id && e.courseId === courseId);
      if (!hasEnrollment) {
        db.enrollments.push({
          id: `enr_${crypto4.randomUUID()}`,
          userId: student.id,
          courseId,
          enrolledAt: (/* @__PURE__ */ new Date()).toISOString(),
          completedLessonIds: [],
          quizScores: {},
          notesByLesson: {}
        });
      }
    } else {
      student.grantedCourseIds = student.grantedCourseIds.filter((id) => id !== courseId);
      student.subjectAccess[courseId] = {
        courseId,
        status: "revoked",
        paymentReference: paymentReference || existing?.paymentReference,
        amountGhs: amountGhs || existing?.amountGhs,
        requestedAt: existing?.requestedAt,
        grantedAt: existing?.grantedAt,
        grantedBy: req.authUser.name,
        note: note || "Subject access revoked by Administration"
      };
    }
    saveDb(db);
    res.json({ student: toPublicUser(student) });
  });
  app2.get("/api/packages", (_req, res) => {
    res.json({ packages: TUITION_PACKAGES });
  });
  app2.get("/api/payments/mine", requireAuth, (req, res) => {
    const db = getDb();
    const payments = db.payments.filter((p) => p.userId === req.authUser.userId);
    res.json({ payments });
  });
  app2.post("/api/payments/checkout", requireAuth, (req, res) => {
    const packageId = sanitizeText(req.body?.packageId, 40);
    const pkg = getPackageById(packageId);
    if (!pkg) {
      res.status(400).json({ error: "Selected tuition package is invalid." });
      return;
    }
    const methodRaw = sanitizeText(req.body?.paymentMethod, 40);
    const validMethods = [
      "MTN Mobile Money",
      "Telecel Cash",
      "AT Money",
      "Card / Bank Transfer"
    ];
    const paymentMethod = validMethods.includes(methodRaw) ? methodRaw : "MTN Mobile Money";
    const payerPhone = sanitizeText(req.body?.payerPhone, 30);
    if (payerPhone.length < 7) {
      res.status(400).json({ error: "Please enter a valid mobile money number or payer reference." });
      return;
    }
    const selectedElectives = Array.isArray(req.body?.selectedElectives) ? req.body.selectedElectives.map((s) => sanitizeText(s, 60)).filter(Boolean).slice(0, pkg.electivesCount) : [];
    if (pkg.electivesCount > 0 && selectedElectives.length === 0) {
      res.status(400).json({
        error: `Please select at least 1 elective subject for the ${pkg.name} package.`
      });
      return;
    }
    const db = getDb();
    const user = db.users.find((u) => u.id === req.authUser.userId);
    if (!user || user.role !== "student") {
      res.status(403).json({ error: "Please sign in with a Student account to make package payments." });
      return;
    }
    const studentTrack = resolveUserTrack(user.gradeLevel);
    const validElectivesForTrack = new Set(getElectivesForTrack(studentTrack, "All"));
    const invalidElective = selectedElectives.find((el) => !validElectivesForTrack.has(el));
    if (invalidElective) {
      res.status(400).json({
        error: `"${invalidElective}" is not an elective subject in your registered track (${studentTrack}).`
      });
      return;
    }
    const requestedCourseIds = Array.isArray(req.body?.courseIds) ? Array.from(
      new Set(req.body.courseIds.map((c) => sanitizeText(c, 80)).filter(Boolean))
    ) : [];
    const courseById = new Map(db.courses.map((c) => [c.id, c]));
    for (const reqId of requestedCourseIds) {
      const target = courseById.get(reqId);
      if (target && target.level !== studentTrack) {
        res.status(403).json({
          error: `Track restricted: "${target.title}" belongs to ${target.level}, outside your registered ${studentTrack} track.`
        });
        return;
      }
    }
    const requestedTargets = requestedCourseIds.map((id) => courseById.get(id)).filter((c) => Boolean(c && c.level === studentTrack));
    if (pkg.electivesCount < 5) {
      const selectedLower = new Set(selectedElectives.map((s) => s.toLowerCase()));
      const requestedElectives = requestedTargets.filter((c) => getCourseCategory(c) === "elective");
      const disallowedElective = requestedElectives.find(
        (c) => !selectedLower.has(c.subject.toLowerCase())
      );
      if (disallowedElective || requestedElectives.length > pkg.electivesCount) {
        res.status(400).json({
          error: `Selected elective courses exceed your ${pkg.name} package allowance (${pkg.electivesCount} elective${pkg.electivesCount === 1 ? "" : "s"}).`
        });
        return;
      }
    }
    let courseIds = requestedTargets.map((c) => c.id);
    if (courseIds.length === 0) {
      const trackCourses = db.courses.filter((c) => c.level === studentTrack);
      const coreTrackCourses = trackCourses.filter((c) => getCourseCategory(c) === "core");
      courseIds = (pkg.electivesCount >= 5 ? trackCourses : coreTrackCourses.length > 0 ? coreTrackCourses : trackCourses).map((c) => c.id);
    }
    const suppliedRef = sanitizeText(req.body?.transactionRef, 40);
    const transactionRef = suppliedRef.length >= 4 ? suppliedRef.toUpperCase() : `BHG-PAY-${crypto4.randomInt(1e5, 999999)}`;
    const payment = {
      id: `pay_${crypto4.randomUUID()}`,
      transactionRef,
      userId: user.id,
      userName: user.name,
      userEmail: user.email,
      packageId: pkg.id,
      packageName: pkg.name,
      priceGhs: pkg.priceGhs,
      billingCycle: pkg.billingCycle,
      paymentMethod,
      payerPhone,
      selectedElectives,
      courseIds,
      status: "pending_verification",
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    if (!Array.isArray(user.grantedCourseIds)) {
      user.grantedCourseIds = [];
    }
    if (!user.subjectAccess || typeof user.subjectAccess !== "object") {
      user.subjectAccess = {};
    }
    const packageSummaryNote = selectedElectives.length > 0 ? `${pkg.name} (${selectedElectives.join(", ")})` : pkg.name;
    for (const cId of courseIds) {
      const alreadyGranted = user.grantedCourseIds.includes(cId);
      user.subjectAccess[cId] = {
        courseId: cId,
        status: alreadyGranted ? "granted" : "pending",
        paymentReference: transactionRef,
        amountGhs: String(pkg.priceGhs),
        requestedAt: payment.createdAt,
        grantedAt: alreadyGranted ? user.subjectAccess[cId]?.grantedAt : void 0,
        grantedBy: alreadyGranted ? user.subjectAccess[cId]?.grantedBy : void 0,
        note: packageSummaryNote
      };
    }
    db.payments.unshift(payment);
    saveDb(db);
    res.status(201).json({ payment, user: toPublicUser(user) });
  });
  app2.get("/api/admin/payments", requireAdmin, (_req, res) => {
    const db = getDb();
    res.json({ payments: db.payments });
  });
  app2.post("/api/admin/payments/:paymentId/approve", requireAdmin, (req, res) => {
    const db = getDb();
    const payment = db.payments.find((p) => p.id === req.params.paymentId);
    if (!payment) {
      res.status(404).json({ error: "Payment transaction not found." });
      return;
    }
    const student = db.users.find((u) => u.id === payment.userId);
    if (!student) {
      res.status(404).json({ error: "Student account for this payment was not found." });
      return;
    }
    const studentTrack = resolveUserTrack(student.gradeLevel);
    const validTrackCourseIdSet = new Set(
      db.courses.filter((c) => c.level === studentTrack).map((c) => c.id)
    );
    const overrideCourseIds = Array.isArray(req.body?.courseIds) ? req.body.courseIds.map((c) => sanitizeText(c, 80)).filter(Boolean) : [];
    for (const cId of overrideCourseIds) {
      if (!validTrackCourseIdSet.has(cId)) {
        res.status(400).json({
          error: `Track mismatch: All unlocked courses must belong to ${studentTrack} (${student.gradeLevel}).`
        });
        return;
      }
    }
    const filteredPaymentCourseIds = payment.courseIds.filter((id) => validTrackCourseIdSet.has(id));
    const targetCourseIds = overrideCourseIds.length > 0 ? overrideCourseIds : filteredPaymentCourseIds;
    const adminNote = sanitizeText(req.body?.adminNote, 300);
    payment.status = "verified";
    payment.courseIds = targetCourseIds;
    payment.verifiedAt = (/* @__PURE__ */ new Date()).toISOString();
    payment.verifiedBy = req.authUser.name;
    if (adminNote) {
      payment.adminNote = adminNote;
    }
    if (!Array.isArray(student.grantedCourseIds)) {
      student.grantedCourseIds = [];
    }
    if (!student.subjectAccess || typeof student.subjectAccess !== "object") {
      student.subjectAccess = {};
    }
    for (const cId of targetCourseIds) {
      if (!student.grantedCourseIds.includes(cId)) {
        student.grantedCourseIds.push(cId);
      }
      student.subjectAccess[cId] = {
        courseId: cId,
        status: "granted",
        paymentReference: payment.transactionRef,
        amountGhs: String(payment.priceGhs),
        requestedAt: payment.createdAt,
        grantedAt: payment.verifiedAt,
        grantedBy: req.authUser.name,
        note: adminNote || `${payment.packageName} verified`
      };
      const hasEnrollment = db.enrollments.some((e) => e.userId === student.id && e.courseId === cId);
      if (!hasEnrollment) {
        db.enrollments.push({
          id: `enr_${crypto4.randomUUID()}`,
          userId: student.id,
          courseId: cId,
          enrolledAt: payment.verifiedAt,
          completedLessonIds: [],
          quizScores: {},
          notesByLesson: {}
        });
      }
    }
    saveDb(db);
    res.json({ payment, student: toPublicUser(student) });
  });
  app2.post("/api/admin/payments/:paymentId/reject", requireAdmin, (req, res) => {
    const db = getDb();
    const payment = db.payments.find((p) => p.id === req.params.paymentId);
    if (!payment) {
      res.status(404).json({ error: "Payment transaction not found." });
      return;
    }
    const adminNote = sanitizeText(req.body?.adminNote, 300) || "Payment reference could not be confirmed.";
    payment.status = "rejected";
    payment.adminNote = adminNote;
    payment.verifiedAt = (/* @__PURE__ */ new Date()).toISOString();
    payment.verifiedBy = req.authUser.name;
    const student = db.users.find((u) => u.id === payment.userId);
    if (student && student.subjectAccess) {
      for (const cId of payment.courseIds) {
        const rec = student.subjectAccess[cId];
        if (rec && rec.paymentReference === payment.transactionRef && !student.grantedCourseIds?.includes(cId)) {
          student.subjectAccess[cId] = {
            ...rec,
            status: "revoked",
            note: adminNote
          };
        }
      }
    }
    saveDb(db);
    res.json({ payment });
  });
  const { processDueReminders, canUserAccessClassroom } = registerVirtualClassroomRoutes(app2, {
    requireAuth,
    requireVerifiedStaff,
    requireAdmin,
    getTeacherAccessRejectionReason,
    enrichPublicUser,
    parseGhanaDateTime,
    formatGhanaDateTimeLabel,
    findCoursesForRoutineSlot,
    isServerlessEnvironment: effectiveServerless
  });
  app2.locals.canUserAccessClassroom = canUserAccessClassroom;
  app2.get("/api/reminders", requireAuth, (req, res) => {
    processDueReminders();
    const db = getDb();
    const session = req.authUser;
    if (session.role === "admin") {
      res.json({ reminders: db.reminders });
      return;
    }
    const user = db.users.find((u) => u.id === session.userId);
    if (!user) {
      res.json({ reminders: [] });
      return;
    }
    if (session.role === "instructor") {
      const rejection = getTeacherAccessRejectionReason(db, session);
      if (rejection) {
        res.status(403).json({ error: rejection });
        return;
      }
      const enrichedUser = enrichPublicUser(user, db.courses);
      const filtered2 = db.reminders.filter((r) => {
        if (r.createdBy.toLowerCase() === user.name.toLowerCase()) return true;
        if (r.recipientUserIds.includes(user.id)) return true;
        if (r.teacherNames.some((t) => t.toLowerCase() === user.name.toLowerCase())) return true;
        if (isSubjectAssignedToTeacher(
          enrichedUser,
          { courseId: r.courseId, subjectName: r.subject, level: r.level },
          db.courses
        )) {
          return true;
        }
        return false;
      });
      res.json({ reminders: filtered2 });
      return;
    }
    const granted = new Set(Array.isArray(user.grantedCourseIds) ? user.grantedCourseIds : []);
    const enrolled = new Set(db.enrollments.filter((e) => e.userId === user.id).map((e) => e.courseId));
    const studentTrack = resolveUserTrack(user.gradeLevel);
    const filtered = db.reminders.filter((r) => {
      if (r.reminderStatus === "scheduled") return false;
      if (r.recipientUserIds.includes(user.id)) return true;
      if (granted.has(r.courseId) || enrolled.has(r.courseId)) return true;
      if (r.level === studentTrack && Array.isArray(r.matchedCourseIds) && r.matchedCourseIds.some((cid) => granted.has(cid) || enrolled.has(cid))) {
        return true;
      }
      return false;
    });
    res.json({ reminders: filtered });
  });
  app2.post("/api/reminders/:reminderId/read", requireAuth, (req, res) => {
    const db = getDb();
    const reminder = db.reminders.find((r) => r.id === req.params.reminderId);
    if (!reminder) {
      res.status(404).json({ error: "Reminder not found." });
      return;
    }
    const userId = req.authUser.userId;
    if (!reminder.readByUserIds.includes(userId)) {
      reminder.readByUserIds.push(userId);
      saveDb(db);
    }
    res.json({ reminder });
  });
  app2.delete("/api/reminders/:reminderId", requireVerifiedStaff, (req, res) => {
    const db = getDb();
    const targetReminder = db.reminders.find((r) => r.id === req.params.reminderId);
    if (!targetReminder) {
      res.status(404).json({ error: "Reminder not found." });
      return;
    }
    if (req.authUser.role === "instructor") {
      const teacherRaw = db.users.find((u) => u.id === req.authUser.userId);
      const teacherUser = teacherRaw ? enrichPublicUser(teacherRaw, db.courses) : null;
      const canDelete = Boolean(teacherUser) && (targetReminder.createdBy.toLowerCase() === teacherUser.name.toLowerCase() || isSubjectAssignedToTeacher(
        teacherUser,
        { courseId: targetReminder.courseId, subjectName: targetReminder.subject, level: targetReminder.level },
        db.courses
      ));
      if (!canDelete) {
        res.status(403).json({ error: "You can only delete reminders for your assigned teaching subjects." });
        return;
      }
    }
    db.reminders = db.reminders.filter((r) => r.id !== req.params.reminderId);
    saveDb(db);
    res.json({ ok: true });
  });
  const DOCS_DIR = path4.join(resolveWritableDataDir(), "teacher-docs");
  function ensureDocsDir() {
    if (!fs4.existsSync(DOCS_DIR)) {
      fs4.mkdirSync(DOCS_DIR, { recursive: true });
    }
  }
  function resolveSafeDocPath(storageFileName) {
    const clean = path4.basename(storageFileName);
    if (!clean || clean !== storageFileName || clean.includes("..")) {
      throw new Error("Invalid document path.");
    }
    const resolved = path4.resolve(DOCS_DIR, clean);
    if (!resolved.startsWith(`${DOCS_DIR}${path4.sep}`)) {
      throw new Error("Invalid document storage reference.");
    }
    return resolved;
  }
  async function validateAndSaveDocuments(rawDocs) {
    if (!Array.isArray(rawDocs) || rawDocs.length === 0) {
      return { docs: [] };
    }
    if (rawDocs.length > 4) {
      return { docs: [], error: "You can upload at most 4 supporting documents per submission." };
    }
    ensureDocsDir();
    const saved = [];
    const allowedMimes = /* @__PURE__ */ new Set([
      "application/pdf",
      "image/png",
      "image/jpeg"
    ]);
    for (const item of rawDocs) {
      if (!item || typeof item !== "object") continue;
      const rec = item;
      const originalName = sanitizeText(rec.originalName, 140).replace(/[^\w.\-\s()]/g, "_") || "document";
      const mimeTypeRaw = sanitizeText(rec.mimeType, 40).toLowerCase();
      const normalizedMime = mimeTypeRaw === "image/jpg" ? "image/jpeg" : mimeTypeRaw;
      if (!allowedMimes.has(normalizedMime)) {
        return { docs: [], error: `Unsupported file type for "${originalName}". Upload PDF, PNG, or JPG files only.` };
      }
      const b64 = typeof rec.base64Data === "string" ? rec.base64Data.trim() : "";
      if (!b64 || !/^[A-Za-z0-9+/=]+$/.test(b64)) {
        return { docs: [], error: `Invalid file encoding for "${originalName}".` };
      }
      const buf = Buffer.from(b64, "base64");
      if (buf.length < 16 || buf.length > 3 * 1024 * 1024) {
        return { docs: [], error: `"${originalName}" must be under 3 MB.` };
      }
      const isPdf = buf.subarray(0, 5).toString("ascii") === "%PDF-";
      const isPng = buf.length >= 8 && buf[0] === 137 && buf[1] === 80 && buf[2] === 78 && buf[3] === 71;
      const isJpeg = buf.length >= 3 && buf[0] === 255 && buf[1] === 216 && buf[2] === 255;
      if (normalizedMime === "application/pdf" && !isPdf || normalizedMime === "image/png" && !isPng || normalizedMime === "image/jpeg" && !isJpeg) {
        return { docs: [], error: `"${originalName}" file signature does not match ${normalizedMime}.` };
      }
      const ext = normalizedMime === "application/pdf" ? "pdf" : normalizedMime === "image/png" ? "png" : "jpg";
      const docId = `doc_${crypto4.randomUUID()}`;
      const storageFileName = `${docId}.${ext}`;
      const targetPath = resolveSafeDocPath(storageFileName);
      fs4.writeFileSync(targetPath, buf);
      await savePersistedBlob("teacher-docs", storageFileName, buf);
      saved.push({
        id: docId,
        originalName,
        mimeType: normalizedMime,
        sizeBytes: buf.length,
        uploadedAt: (/* @__PURE__ */ new Date()).toISOString(),
        verified: false,
        storageFileName
      });
    }
    return { docs: saved };
  }
  function toPublicTeacherApplication(app3) {
    return {
      ...app3,
      documents: app3.documents.map(({ storageFileName: _s, ...pubDoc }) => pubDoc)
    };
  }
  app2.post("/api/teacher-applications", async (req, res) => {
    const fullName = sanitizeText(req.body?.fullName, 100);
    const email = sanitizeText(req.body?.email, 120).toLowerCase();
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const phone = sanitizeText(req.body?.phone, 40);
    const location = sanitizeText(req.body?.location, 120);
    const gender = sanitizeText(req.body?.gender, 30) || void 0;
    const schoolOrInstitution = sanitizeText(req.body?.schoolOrInstitution, 140);
    const yearsExperience = Math.max(0, Math.min(60, Number(req.body?.yearsExperience) || 0));
    const experienceSummary = sanitizeText(req.body?.experienceSummary, 1500);
    const qualifications = sanitizeText(req.body?.qualifications, 400);
    if (fullName.length < 2) {
      res.status(400).json({ error: "Please enter your full name (at least 2 characters)." });
      return;
    }
    if (!isValidEmail(email)) {
      res.status(400).json({ error: "Please enter a valid email address." });
      return;
    }
    if (password.length < 6 || password.length > 100) {
      res.status(400).json({ error: "Account password must be between 6 and 100 characters." });
      return;
    }
    if (phone.length < 7) {
      res.status(400).json({ error: "Please provide a valid contact phone number." });
      return;
    }
    if (location.length < 2 || schoolOrInstitution.length < 2) {
      res.status(400).json({ error: "Please enter your residential location and school or institution." });
      return;
    }
    if (qualifications.length < 3 || experienceSummary.length < 10) {
      res.status(400).json({ error: "Please describe your qualifications and teaching experience." });
      return;
    }
    const db = getDb();
    if (db.users.some((u) => u.email === email)) {
      res.status(409).json({
        error: "An account with this email already exists. Please sign in to check your application status."
      });
      return;
    }
    const subjectsTaught = sanitizeAssignedSubjects(req.body?.subjectsTaught, db.courses);
    if (subjectsTaught.length === 0) {
      res.status(400).json({ error: "Please select at least 1 teaching subject." });
      return;
    }
    const validLevels = ["Upper Primary", "JHS / BECE", "SHS / WASSCE"];
    const rawLevels = Array.isArray(req.body?.educationalLevels) ? req.body.educationalLevels.filter(
      (lvl) => typeof lvl === "string" && validLevels.includes(lvl)
    ) : [];
    const derivedLevels = Array.from(
      /* @__PURE__ */ new Set([...rawLevels, ...subjectsTaught.map((s) => s.level)])
    );
    const docResult = await validateAndSaveDocuments(req.body?.documents);
    if (docResult.error) {
      res.status(400).json({ error: docResult.error });
      return;
    }
    if (docResult.docs.length === 0) {
      res.status(400).json({
        error: "Please upload at least 1 supporting document (CV, degree/diploma certificate, or NTC license in PDF, PNG, or JPG)."
      });
      return;
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const userId = `usr_${crypto4.randomUUID()}`;
    const applicationId = `tapp_${crypto4.randomUUID()}`;
    const referenceCode = `BHG-TCH-${crypto4.randomInt(1e3, 9999)}`;
    const { hash, salt } = hashPassword(password);
    const derivedSpec = Array.from(new Set(subjectsTaught.map((s) => s.subjectName))).join(", ").slice(0, 200);
    const newUser = {
      id: userId,
      name: fullName,
      email,
      role: "instructor",
      gradeLevel: "Faculty Tutor",
      subjectSpecialization: derivedSpec,
      assignedSubjects: subjectsTaught,
      teacherStatus: "Pending Verification",
      isSuspended: false,
      teacherApplicationId: applicationId,
      phone,
      schoolOrInstitution,
      qualifications,
      grantedCourseIds: [],
      subjectAccess: {},
      passwordHash: hash,
      salt,
      createdAt: nowIso
    };
    const application = {
      id: applicationId,
      referenceCode,
      userId,
      fullName,
      email,
      phone,
      location,
      gender,
      schoolOrInstitution,
      educationalLevels: derivedLevels,
      subjectsTaught,
      yearsExperience,
      experienceSummary,
      qualifications,
      documents: docResult.docs,
      status: "Pending Verification",
      documentsVerified: false,
      createdAt: nowIso,
      updatedAt: nowIso
    };
    db.users.push(newUser);
    db.teacherApplications.unshift(application);
    saveDb(db);
    const pubUser = enrichPublicUser(newUser, db.courses);
    const token = signSessionToken(pubUser);
    res.status(201).json({
      token,
      user: pubUser,
      application: toPublicTeacherApplication(application)
    });
  });
  app2.get("/api/teacher-applications/mine", requireAuth, (req, res) => {
    const db = getDb();
    const session = req.authUser;
    if (session.role !== "instructor" && session.role !== "admin") {
      res.status(403).json({ error: "Only teacher accounts have teacher verification applications." });
      return;
    }
    const user = db.users.find((u) => u.id === session.userId);
    const appRecord = db.teacherApplications.find(
      (a) => a.userId === session.userId || user?.teacherApplicationId && a.id === user.teacherApplicationId
    );
    res.json({
      user: user ? enrichPublicUser(user, db.courses) : null,
      application: appRecord ? toPublicTeacherApplication(appRecord) : null
    });
  });
  app2.post("/api/teacher-applications/mine/respond", requireAuth, async (req, res) => {
    const session = req.authUser;
    if (session.role !== "instructor") {
      res.status(403).json({ error: "Only teacher applicants can update their application response." });
      return;
    }
    const db = getDb();
    const user = db.users.find((u) => u.id === session.userId);
    const appRecord = db.teacherApplications.find(
      (a) => a.userId === session.userId || user?.teacherApplicationId && a.id === user.teacherApplicationId
    );
    if (!appRecord || !user) {
      res.status(404).json({ error: "Teacher application not found." });
      return;
    }
    if (appRecord.status === "Rejected") {
      res.status(403).json({ error: "Rejected applications cannot be resubmitted through this form." });
      return;
    }
    const applicantResponse = sanitizeText(req.body?.applicantResponse, 1500);
    const docResult = await validateAndSaveDocuments(req.body?.documents);
    if (docResult.error) {
      res.status(400).json({ error: docResult.error });
      return;
    }
    if (applicantResponse.length < 3 && docResult.docs.length === 0) {
      res.status(400).json({ error: "Please provide additional details or upload supporting documents." });
      return;
    }
    if (appRecord.documents.length + docResult.docs.length > 8) {
      res.status(400).json({ error: "Maximum 8 total supporting documents allowed per application." });
      return;
    }
    if (applicantResponse) {
      appRecord.applicantResponse = applicantResponse;
    }
    if (docResult.docs.length > 0) {
      appRecord.documents.push(...docResult.docs);
    }
    appRecord.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    saveDb(db);
    res.json({
      application: toPublicTeacherApplication(appRecord),
      user: enrichPublicUser(user, db.courses)
    });
  });
  app2.get("/api/teacher-applications/:appId/documents/:docId", requireAuth, async (req, res) => {
    const db = getDb();
    const appRecord = db.teacherApplications.find((a) => a.id === req.params.appId);
    if (!appRecord) {
      res.status(404).json({ error: "Teacher application not found." });
      return;
    }
    const session = req.authUser;
    if (session.role !== "admin" && session.userId !== appRecord.userId) {
      res.status(403).json({ error: "Access denied to supporting document." });
      return;
    }
    const doc = appRecord.documents.find((d) => d.id === req.params.docId);
    if (!doc) {
      res.status(404).json({ error: "Document not found." });
      return;
    }
    try {
      const safePath = resolveSafeDocPath(doc.storageFileName);
      const safeFileName = doc.originalName.replace(/["\\\r\n]/g, "_");
      res.setHeader("Content-Type", doc.mimeType);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Content-Disposition", `attachment; filename="${safeFileName}"`);
      if (fs4.existsSync(safePath)) {
        res.sendFile(safePath);
        return;
      }
      const remoteBuf = await loadPersistedBlob("teacher-docs", doc.storageFileName);
      if (remoteBuf) {
        res.send(remoteBuf);
        return;
      }
      res.status(404).json({ error: "Document file no longer exists on server." });
    } catch {
      res.status(400).json({ error: "Invalid document reference." });
    }
  });
  app2.get("/api/admin/teacher-applications", requireAdmin, (_req, res) => {
    const db = getDb();
    const applications = [...db.teacherApplications].sort((a, b) => {
      const order = { "Pending Verification": 0, Verified: 1, Rejected: 2 };
      const diff = order[a.status] - order[b.status];
      if (diff !== 0) return diff;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    }).map(toPublicTeacherApplication);
    const teachers = db.users.filter((u) => u.role === "instructor").map((u) => enrichPublicUser(u, db.courses)).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    res.json({ applications, teachers });
  });
  app2.patch("/api/admin/teacher-applications/:appId", requireAdmin, (req, res) => {
    const action = sanitizeText(req.body?.action, 30);
    if (!["verify_documents", "request_info", "approve", "reject"].includes(action)) {
      res.status(400).json({ error: "Valid action (verify_documents, request_info, approve, reject) is required." });
      return;
    }
    const db = getDb();
    const appRecord = db.teacherApplications.find((a) => a.id === req.params.appId);
    if (!appRecord) {
      res.status(404).json({ error: "Teacher application not found." });
      return;
    }
    const teacher = db.users.find((u) => u.id === appRecord.userId);
    if (!teacher) {
      res.status(404).json({ error: "Applicant teacher account not found." });
      return;
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const adminNote = sanitizeText(req.body?.adminNote, 600);
    const infoRequestedNote = sanitizeText(req.body?.infoRequestedNote, 600);
    if (action === "verify_documents") {
      const nextVerified = req.body?.documentsVerified !== false;
      appRecord.documentsVerified = nextVerified;
      appRecord.documents = appRecord.documents.map((d) => ({ ...d, verified: nextVerified }));
      if (adminNote) appRecord.adminNote = adminNote;
      appRecord.reviewedBy = req.authUser.name;
      appRecord.reviewedAt = nowIso;
      appRecord.updatedAt = nowIso;
      saveDb(db);
      res.json({
        application: toPublicTeacherApplication(appRecord),
        teacher: enrichPublicUser(teacher, db.courses)
      });
      return;
    }
    if (action === "request_info") {
      if (infoRequestedNote.length < 5) {
        res.status(400).json({ error: "Please specify what additional information or document is needed." });
        return;
      }
      appRecord.status = "Pending Verification";
      appRecord.infoRequestedNote = infoRequestedNote;
      if (adminNote) appRecord.adminNote = adminNote;
      appRecord.reviewedBy = req.authUser.name;
      appRecord.reviewedAt = nowIso;
      appRecord.updatedAt = nowIso;
      teacher.teacherStatus = "Pending Verification";
      saveDb(db);
      res.json({
        application: toPublicTeacherApplication(appRecord),
        teacher: enrichPublicUser(teacher, db.courses)
      });
      return;
    }
    if (action === "approve") {
      const requestedSubjects = Array.isArray(req.body?.assignedSubjects) ? sanitizeAssignedSubjects(req.body.assignedSubjects, db.courses) : appRecord.subjectsTaught;
      if (requestedSubjects.length === 0) {
        res.status(400).json({ error: "Please assign at least 1 teaching subject before approving this teacher." });
        return;
      }
      appRecord.subjectsTaught = requestedSubjects;
      appRecord.educationalLevels = Array.from(new Set(requestedSubjects.map((s) => s.level)));
      appRecord.status = "Verified";
      appRecord.documentsVerified = true;
      appRecord.documents = appRecord.documents.map((d) => ({ ...d, verified: true }));
      appRecord.infoRequestedNote = void 0;
      if (adminNote) appRecord.adminNote = adminNote;
      appRecord.reviewedBy = req.authUser.name;
      appRecord.reviewedAt = nowIso;
      appRecord.updatedAt = nowIso;
      teacher.teacherStatus = "Verified";
      teacher.isSuspended = false;
      teacher.suspensionReason = void 0;
      teacher.assignedSubjects = requestedSubjects;
      teacher.subjectSpecialization = Array.from(new Set(requestedSubjects.map((s) => s.subjectName))).join(", ").slice(0, 200);
      teacher.schoolOrInstitution = appRecord.schoolOrInstitution;
      teacher.qualifications = appRecord.qualifications;
      teacher.phone = appRecord.phone;
      saveDb(db);
      res.json({
        application: toPublicTeacherApplication(appRecord),
        teacher: enrichPublicUser(teacher, db.courses)
      });
      return;
    }
    appRecord.status = "Rejected";
    appRecord.adminNote = adminNote || "Application did not meet B.H.G faculty verification requirements.";
    appRecord.reviewedBy = req.authUser.name;
    appRecord.reviewedAt = nowIso;
    appRecord.updatedAt = nowIso;
    teacher.teacherStatus = "Rejected";
    teacher.isSuspended = false;
    saveDb(db);
    res.json({
      application: toPublicTeacherApplication(appRecord),
      teacher: enrichPublicUser(teacher, db.courses)
    });
  });
  app2.patch("/api/admin/teachers/:teacherId/suspension", requireAdmin, (req, res) => {
    const db = getDb();
    const teacher = db.users.find((u) => u.id === req.params.teacherId && u.role === "instructor");
    if (!teacher) {
      res.status(404).json({ error: "Teacher account not found." });
      return;
    }
    const suspended = Boolean(req.body?.suspended);
    const reason = sanitizeText(req.body?.reason, 400);
    teacher.isSuspended = suspended;
    teacher.suspensionReason = suspended ? reason || "Suspended by B.H.G Administration pending academic review." : void 0;
    if (teacher.teacherApplicationId) {
      const appRecord = db.teacherApplications.find((a) => a.id === teacher.teacherApplicationId);
      if (appRecord) {
        appRecord.adminNote = suspended ? `Teacher account suspended by ${req.authUser.name}: ${teacher.suspensionReason}` : `Teacher account reinstated by ${req.authUser.name}.`;
        appRecord.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      }
    }
    saveDb(db);
    res.json({ teacher: enrichPublicUser(teacher, db.courses) });
  });
  app2.put("/api/admin/teachers/:teacherId/subjects", requireAdmin, (req, res) => {
    const db = getDb();
    const teacher = db.users.find((u) => u.id === req.params.teacherId && u.role === "instructor");
    if (!teacher) {
      res.status(404).json({ error: "Teacher account not found." });
      return;
    }
    const assignedSubjects = sanitizeAssignedSubjects(req.body?.assignedSubjects, db.courses);
    teacher.assignedSubjects = assignedSubjects;
    teacher.subjectSpecialization = assignedSubjects.length > 0 ? Array.from(new Set(assignedSubjects.map((s) => s.subjectName))).join(", ").slice(0, 200) : teacher.subjectSpecialization;
    if (teacher.teacherApplicationId) {
      const appRecord = db.teacherApplications.find((a) => a.id === teacher.teacherApplicationId);
      if (appRecord && assignedSubjects.length > 0) {
        appRecord.subjectsTaught = assignedSubjects;
        appRecord.educationalLevels = Array.from(new Set(assignedSubjects.map((s) => s.level)));
        appRecord.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      }
    }
    saveDb(db);
    res.json({ teacher: enrichPublicUser(teacher, db.courses) });
  });
  app2.get("/api/admin/password-resets", requireAdmin, (_req, res) => {
    const db = getDb();
    const list = db.passwordResets.slice(0, 60).map(toPublicPasswordReset);
    res.json({ requests: list });
  });
  app2.post("/api/admin/password-resets/:requestId/issue", requireAdmin, async (req, res) => {
    const db = getDb();
    const record = db.passwordResets.find((r) => r.id === req.params.requestId);
    if (!record) {
      res.status(404).json({ error: "Password recovery request not found." });
      return;
    }
    const user = db.users.find(
      (u) => u.id === record.userId && (u.role === "student" || u.role === "instructor")
    );
    if (!user) {
      res.status(404).json({ error: "Target account no longer exists." });
      return;
    }
    const rawCode = String(crypto4.randomInt(1e5, 1e6));
    const rawToken = crypto4.randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 15 * 60 * 1e3).toISOString();
    record.codeHash = hashRecoverySecret(rawCode);
    record.tokenHash = hashRecoverySecret(rawToken);
    record.expiresAt = expiresAt;
    record.attempts = 0;
    record.used = false;
    record.issuedByName = req.authUser?.name || "B.H.G Administration";
    saveDb(db);
    if (isEmailDeliveryConfigured()) {
      const tabName = user.role === "instructor" ? "teacher" : "student";
      const resetUrl = `${resolveAppBaseUrl(req)}/login?tab=${tabName}&resetToken=${encodeURIComponent(rawToken)}&email=${encodeURIComponent(user.email)}`;
      await sendPasswordResetEmail({
        toEmail: user.email,
        recipientName: user.name,
        roleLabel: user.role === "instructor" ? "Teacher" : "Student",
        code: rawCode,
        resetUrl
      }).catch(() => {
      });
    }
    res.json({
      request: toPublicPasswordReset(record),
      recoveryCode: rawCode,
      expiresAt
    });
  });
  app2.post("/api/admin/users/:userId/issue-reset", requireAdmin, async (req, res) => {
    const db = getDb();
    const user = db.users.find(
      (u) => u.id === req.params.userId && (u.role === "student" || u.role === "instructor")
    );
    if (!user) {
      res.status(404).json({ error: "Student or teacher account not found." });
      return;
    }
    for (const existing of db.passwordResets) {
      if (existing.userId === user.id && !existing.used) {
        existing.used = true;
      }
    }
    const nowMs = Date.now();
    const rawCode = String(crypto4.randomInt(1e5, 1e6));
    const rawToken = crypto4.randomBytes(32).toString("hex");
    const expiresAt = new Date(nowMs + 15 * 60 * 1e3).toISOString();
    const emailConfigured = isEmailDeliveryConfigured();
    const record = {
      id: `pwr_${crypto4.randomUUID()}`,
      userId: user.id,
      userName: user.name,
      email: user.email,
      role: user.role === "instructor" ? "instructor" : "student",
      deliveryMode: emailConfigured ? "email" : "admin_assist",
      tokenHash: hashRecoverySecret(rawToken),
      codeHash: hashRecoverySecret(rawCode),
      expiresAt,
      attempts: 0,
      used: false,
      issuedByName: req.authUser?.name || "B.H.G Administration",
      createdAt: new Date(nowMs).toISOString()
    };
    db.passwordResets.unshift(record);
    saveDb(db);
    if (emailConfigured) {
      const tabName = user.role === "instructor" ? "teacher" : "student";
      const resetUrl = `${resolveAppBaseUrl(req)}/login?tab=${tabName}&resetToken=${encodeURIComponent(rawToken)}&email=${encodeURIComponent(user.email)}`;
      await sendPasswordResetEmail({
        toEmail: user.email,
        recipientName: user.name,
        roleLabel: user.role === "instructor" ? "Teacher" : "Student",
        code: rawCode,
        resetUrl
      }).catch(() => {
      });
    }
    res.json({
      request: toPublicPasswordReset(record),
      recoveryCode: rawCode,
      expiresAt
    });
  });
  app2.get("/api/teacher/dashboard", requireVerifiedStaff, (req, res) => {
    const db = getDb();
    const session = req.authUser;
    const isAdmin = session.role === "admin";
    const teacherRaw = isAdmin ? null : db.users.find((u) => u.id === session.userId);
    const teacherUser = teacherRaw ? enrichPublicUser(teacherRaw, db.courses) : null;
    const assignedSubjects = isAdmin ? getAllCatalogSubjects(db.courses) : teacherUser?.assignedSubjects || [];
    const scopedCourses = isAdmin ? db.courses : db.courses.filter(
      (c) => isSubjectAssignedToTeacher(
        teacherUser,
        { courseId: c.id, subjectName: c.subjectName || c.subject, level: c.level },
        db.courses
      )
    );
    const scopedCourseIds = new Set(scopedCourses.map((c) => c.id));
    for (const subj of assignedSubjects) {
      if (subj.linkedCourseId) scopedCourseIds.add(subj.linkedCourseId);
    }
    const allStudents = db.users.filter((u) => u.role === "student");
    const uniqueStudentIds = /* @__PURE__ */ new Set();
    const studentsBySubject = [];
    const seenSubjectCourse = /* @__PURE__ */ new Set();
    const subjectsToCount = assignedSubjects.length > 0 ? assignedSubjects : scopedCourses.map((c) => ({
      subjectName: c.subjectName || c.subject,
      level: c.level,
      category: c.category === "elective" ? "Elective Subjects" : "Core Subjects",
      linkedCourseId: c.id
    }));
    for (const subj of subjectsToCount) {
      const matchedCourse = db.courses.find((c) => c.id === subj.linkedCourseId) || scopedCourses.find(
        (c) => c.level === subj.level && (c.subjectName || c.subject).toLowerCase() === subj.subjectName.toLowerCase()
      );
      if (!matchedCourse) continue;
      const dedupKey = `${subj.level}::${subj.subjectName.toLowerCase()}::${matchedCourse.id}`;
      if (seenSubjectCourse.has(dedupKey)) continue;
      seenSubjectCourse.add(dedupKey);
      const enrolledInCourse = allStudents.filter((st) => {
        const hasGranted = Array.isArray(st.grantedCourseIds) && st.grantedCourseIds.includes(matchedCourse.id);
        const hasAccessRecord = st.subjectAccess?.[matchedCourse.id]?.status === "granted";
        const hasEnrollment = db.enrollments.some(
          (e) => e.userId === st.id && e.courseId === matchedCourse.id
        );
        return hasGranted || hasAccessRecord || hasEnrollment;
      });
      for (const st of enrolledInCourse) {
        uniqueStudentIds.add(st.id);
      }
      studentsBySubject.push({
        subjectName: subj.subjectName,
        level: subj.level,
        courseId: matchedCourse.id,
        courseTitle: matchedCourse.title,
        studentCount: enrolledInCourse.length,
        students: enrolledInCourse.map((st) => ({
          id: st.id,
          name: st.name,
          gradeLevel: st.gradeLevel
        }))
      });
    }
    const liveSessions = isAdmin ? db.liveSessions : db.liveSessions.filter(
      (s) => isSubjectAssignedToTeacher(
        teacherUser,
        { courseId: "", subjectName: s.subject, level: s.level },
        db.courses
      )
    );
    const virtualClassrooms = [...db.virtualClassrooms].filter(
      (cls) => isAdmin || cls.createdByUserId === session.userId || cls.assignedTeacherIds.includes(session.userId) || isSubjectAssignedToTeacher(
        teacherUser,
        { courseId: cls.courseId, subjectName: cls.subjectName, level: cls.level },
        db.courses
      )
    ).sort((a, b) => new Date(a.startTimeIso).getTime() - new Date(b.startTimeIso).getTime());
    const routineSlots = isAdmin ? db.routineSlots : db.routineSlots.filter(
      (r) => isSubjectAssignedToTeacher(
        teacherUser,
        { courseId: "", subjectName: r.subject, level: r.track },
        db.courses
      )
    );
    const reminders = isAdmin ? db.reminders : db.reminders.filter(
      (r) => r.recipientUserIds.includes(session.userId) || isSubjectAssignedToTeacher(
        teacherUser,
        { courseId: r.courseId, subjectName: r.subject, level: r.level },
        db.courses
      )
    );
    const pendingAssignmentsCount = db.assignments.filter(
      (a) => a.status === "submitted" && (isAdmin || scopedCourseIds.has(a.courseId))
    ).length;
    const payload = {
      assignedSubjects,
      activeStudentsCount: uniqueStudentIds.size,
      studentsBySubject,
      courses: scopedCourses,
      liveSessions,
      virtualClassrooms,
      routineSlots,
      reminders,
      pendingAssignmentsCount
    };
    res.json(payload);
  });
  app2.post("/api/teacher/ai-generate-questions", requireVerifiedStaff, async (req, res) => {
    const db = getDb();
    const session = req.authUser;
    const isAdmin = session.role === "admin";
    const teacherRaw = isAdmin ? null : db.users.find((u) => u.id === session.userId);
    const teacherUser = teacherRaw ? enrichPublicUser(teacherRaw, db.courses) : null;
    const subjectName = sanitizeText(req.body?.subjectName, 80);
    const levelRaw = sanitizeText(req.body?.level, 30);
    const courseId = sanitizeText(req.body?.courseId, 80);
    const level = levelRaw === "Upper Primary" || levelRaw === "JHS / BECE" || levelRaw === "SHS / WASSCE" ? levelRaw : "JHS / BECE";
    if (!subjectName) {
      res.status(400).json({ error: "Please select a subject before generating questions." });
      return;
    }
    if (!isAdmin) {
      if (!teacherUser || !isSubjectAssignedToTeacher(teacherUser, { courseId, subjectName, level }, db.courses)) {
        res.status(403).json({
          error: "You can only generate AI question sets for subjects assigned to your verified teacher profile."
        });
        return;
      }
    }
    const qTypeRaw = sanitizeText(req.body?.questionType, 30);
    const questionType = qTypeRaw === "theory" || qTypeRaw === "mixed" ? qTypeRaw : "multiple_choice";
    const questionCount = Math.max(3, Math.min(20, Math.round(Number(req.body?.questionCount) || 5)));
    const difficulty = sanitizeText(req.body?.difficulty, 80) || "BECE / WASSCE Exam Standard";
    const notesText = sanitizeText(req.body?.notesText, 3e4);
    const extraInstructions = sanitizeText(req.body?.extraInstructions, 600);
    const rawFiles = Array.isArray(req.body?.files) ? req.body.files : [];
    if (rawFiles.length > 3) {
      res.status(400).json({ error: "You can upload up to 3 note files at once." });
      return;
    }
    const parts = [];
    const uploadedNames = [];
    for (const item of rawFiles) {
      if (!item || typeof item !== "object") continue;
      const rec = item;
      const originalName = sanitizeText(rec.originalName, 140) || "notes";
      const lowerName = originalName.toLowerCase();
      let mimeRaw = sanitizeText(rec.mimeType, 60).toLowerCase();
      if (mimeRaw === "image/jpg") mimeRaw = "image/jpeg";
      if ((!mimeRaw || mimeRaw === "application/octet-stream") && lowerName.endsWith(".txt")) {
        mimeRaw = "text/plain";
      } else if ((!mimeRaw || mimeRaw === "application/octet-stream") && lowerName.endsWith(".md")) {
        mimeRaw = "text/markdown";
      }
      const b64 = typeof rec.base64Data === "string" ? rec.base64Data.trim() : "";
      if (!b64 || !/^[A-Za-z0-9+/=]+$/.test(b64)) {
        res.status(400).json({ error: `Invalid file encoding for "${originalName}".` });
        return;
      }
      const buf = Buffer.from(b64, "base64");
      if (buf.length < 8 || buf.length > 6 * 1024 * 1024) {
        res.status(400).json({ error: `"${originalName}" must be under 6 MB.` });
        return;
      }
      if (mimeRaw === "text/plain" || mimeRaw === "text/markdown") {
        if (buf.includes(0)) {
          res.status(400).json({ error: `"${originalName}" does not appear to be valid plain text.` });
          return;
        }
        const extractedText = buf.toString("utf8").trim().slice(0, 35e3);
        if (extractedText) {
          parts.push({ text: `Uploaded note file (${originalName}):
${extractedText}` });
          uploadedNames.push(originalName);
        }
        continue;
      }
      const isPdf = buf.subarray(0, 5).toString("ascii") === "%PDF-";
      const isPng = buf.length >= 8 && buf[0] === 137 && buf[1] === 80 && buf[2] === 78 && buf[3] === 71;
      const isJpeg = buf.length >= 3 && buf[0] === 255 && buf[1] === 216 && buf[2] === 255;
      if (mimeRaw === "application/pdf" && isPdf || mimeRaw === "image/png" && isPng || mimeRaw === "image/jpeg" && isJpeg) {
        parts.push({
          inlineData: {
            mimeType: mimeRaw,
            data: b64
          }
        });
        uploadedNames.push(originalName);
      } else {
        res.status(400).json({
          error: `Unsupported or mismatched file "${originalName}". Upload PDF, TXT, MD, PNG, or JPG notes.`
        });
        return;
      }
    }
    if (parts.length === 0 && notesText.length < 25) {
      res.status(400).json({
        error: "Please upload a study note file (PDF, TXT, MD, PNG, JPG) or paste at least 25 characters of lesson notes."
      });
      return;
    }
    if (notesText) {
      parts.push({ text: `Teacher pasted lesson notes:
${notesText}` });
    }
    const formatInstruction = questionType === "multiple_choice" ? `Generate exactly ${questionCount} multiple_choice questions. Each MUST have kind="multiple_choice", exactly 4 distinct answer choices in options (no "A."/"B." prefixes needed inside strings), a valid correctIndex (0-3), a concise modelAnswer matching the correct option, an explanation referencing the uploaded notes, and marks=1.` : questionType === "theory" ? `Generate exactly ${questionCount} theory / structured essay questions. Each MUST have kind="theory", an empty options array [], correctIndex=0, a thorough step-by-step marking scheme in modelAnswer, a brief grading explanation, and appropriate marks (e.g. 4 to 10 marks per question).` : `Generate exactly ${questionCount} questions mixing multiple_choice (roughly 60%) and theory (roughly 40%). Multiple choice items must have 4 options and correctIndex (0-3) with marks=1; theory items must have options=[] and marks between 4 and 10 with full marking scheme in modelAnswer.`;
    const instructionPrompt = [
      `Create an exam-ready question set strictly grounded in the teacher's provided lesson notes above.`,
      `Subject: ${subjectName}`,
      `Curriculum Level: ${level} (Ghana NaCCA / WAEC BECE / WASSCE standards where applicable)`,
      `Difficulty / Style: ${difficulty}`,
      uploadedNames.length > 0 ? `Source Files: ${uploadedNames.join(", ")}` : "",
      formatInstruction,
      extraInstructions ? `Additional teacher instructions: ${extraInstructions}` : "",
      `Keep every question faithful to the concepts, definitions, formulas, and examples found in the provided notes.`
    ].filter(Boolean).join("\n");
    parts.push({ text: instructionPrompt });
    let ai;
    try {
      ai = getGeminiClient();
    } catch (err) {
      res.status(503).json({
        error: err instanceof Error ? err.message : "AI service is not configured yet."
      });
      return;
    }
    try {
      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: { parts },
        config: {
          systemInstruction: "You are an expert Ghanaian curriculum examiner and senior tutor at By His Grace (B.H.G) Education Consult. Carefully read the teacher-uploaded notes (PDF, images, or text) and craft clear, accurate, syllabus-aligned assessment questions with reliable answers and marking explanations.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type2.OBJECT,
            properties: {
              title: { type: Type2.STRING, description: "Concise assessment title derived from the notes" },
              sourceSummary: {
                type: Type2.STRING,
                description: "2-sentence summary of the key topics extracted from the uploaded notes"
              },
              questions: {
                type: Type2.ARRAY,
                items: {
                  type: Type2.OBJECT,
                  properties: {
                    kind: {
                      type: Type2.STRING,
                      description: 'Either "multiple_choice" or "theory"'
                    },
                    prompt: { type: Type2.STRING, description: "The question text" },
                    options: {
                      type: Type2.ARRAY,
                      items: { type: Type2.STRING },
                      description: "4 options for multiple_choice, or empty array for theory"
                    },
                    correctIndex: {
                      type: Type2.INTEGER,
                      description: "0-based index (0-3) of the correct option for multiple_choice, or 0 for theory"
                    },
                    modelAnswer: {
                      type: Type2.STRING,
                      description: "Correct answer or full step-by-step marking scheme"
                    },
                    explanation: {
                      type: Type2.STRING,
                      description: "Clear pedagogical explanation referencing the notes"
                    },
                    marks: {
                      type: Type2.INTEGER,
                      description: "Marks allocated for this question"
                    }
                  }
                }
              }
            }
          }
        }
      });
      const rawText = (response.text ?? "{}").trim();
      const parsed = JSON.parse(rawText);
      const rawQuestions = Array.isArray(parsed.questions) ? parsed.questions : [];
      if (rawQuestions.length === 0) {
        res.status(502).json({
          error: "The AI could not extract enough readable content from those notes to form questions. Please try clearer notes or paste text."
        });
        return;
      }
      const questions = rawQuestions.slice(0, 20).map((q, idx) => {
        const isTheory = questionType === "theory" || questionType === "mixed" && q.kind === "theory" || (!Array.isArray(q.options) || q.options.length < 2);
        if (isTheory) {
          return {
            id: `aiq_${crypto4.randomBytes(3).toString("hex")}_${idx}`,
            kind: "theory",
            prompt: sanitizeText(q.prompt, 1200) || `Question ${idx + 1}`,
            options: [],
            modelAnswer: sanitizeText(q.modelAnswer, 1800) || "Refer to uploaded lesson notes.",
            explanation: sanitizeText(q.explanation, 800) || "Award marks for each correct step shown.",
            marks: Math.max(1, Math.min(25, Math.round(Number(q.marks) || 5)))
          };
        }
        const cleanOpts = (Array.isArray(q.options) ? q.options : []).slice(0, 4).map((o) => sanitizeText(o, 240)).filter(Boolean);
        while (cleanOpts.length < 4) {
          cleanOpts.push(`Option ${String.fromCharCode(65 + cleanOpts.length)}`);
        }
        const correctIdx = Math.max(0, Math.min(3, Math.round(Number(q.correctIndex) || 0)));
        return {
          id: `aiq_${crypto4.randomBytes(3).toString("hex")}_${idx}`,
          kind: "multiple_choice",
          prompt: sanitizeText(q.prompt, 1e3) || `Question ${idx + 1}`,
          options: cleanOpts,
          correctIndex: correctIdx,
          modelAnswer: sanitizeText(q.modelAnswer, 400) || cleanOpts[correctIdx],
          explanation: sanitizeText(q.explanation, 800) || "Verified against your uploaded lesson notes.",
          marks: Math.max(1, Math.min(5, Math.round(Number(q.marks) || 1)))
        };
      });
      const result = {
        title: sanitizeText(parsed.title, 140) || `${subjectName} \u2014 Assessment Questions`,
        subjectName,
        level,
        questionType,
        difficulty,
        sourceSummary: sanitizeText(parsed.sourceSummary, 500) || `Generated ${questions.length} ${subjectName} questions from your uploaded notes.`,
        questions
      };
      res.json({ result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "AI question generation failed.";
      res.status(502).json({ error: `Unable to generate questions right now: ${msg}` });
    }
  });
  app2.get("/api/admin/overview", requireAdmin, (_req, res) => {
    const db = getDb();
    const students = db.users.map((u) => enrichPublicUser(u, db.courses));
    res.json({
      stats: {
        totalCourses: db.courses.length,
        totalUsers: students.length,
        totalEnrollments: db.enrollments.length,
        pendingAdmissions: db.admissions.filter((a) => a.status === "pending_review").length,
        pendingAssignments: db.assignments.filter((a) => a.status === "submitted").length,
        liveSessionsCount: db.virtualClassrooms.filter((c) => c.status === "live").length + db.liveSessions.length
      },
      students,
      enrollments: db.enrollments
    });
  });
  app2.use("/api", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
  });
  app2.use("/api", (err, _req, res, _next) => {
    const status = typeof err?.status === "number" ? err.status : 500;
    const message = err instanceof Error ? err.message : "Unexpected server error.";
    res.status(status).json({ error: message });
  });
  app2.get("/robots.txt", (req, res) => {
    const baseUrl = resolvePublicBaseUrl(req);
    res.type("text/plain").setHeader("Cache-Control", "public, max-age=3600").send(
      [
        "User-agent: *",
        "Allow: /",
        "Disallow: /api/",
        "Disallow: /admin",
        `Sitemap: ${baseUrl}/sitemap.xml`
      ].join("\n")
    );
  });
  app2.get("/sitemap.xml", (req, res) => {
    const baseUrl = resolvePublicBaseUrl(req);
    const db = getDb();
    const escapeXml = (str) => str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
    const staticRoutes = [
      { path: "/", priority: "1.0", changefreq: "weekly" },
      { path: "/leadership", priority: "0.95", changefreq: "monthly" },
      { path: "/ceo/james-nii-trebi-ahuloo", priority: "0.95", changefreq: "monthly" },
      { path: "/courses", priority: "0.9", changefreq: "weekly" },
      { path: "/packages", priority: "0.85", changefreq: "monthly" },
      { path: "/classroom", priority: "0.85", changefreq: "weekly" },
      { path: "/meetings", priority: "0.8", changefreq: "weekly" },
      { path: "/become-a-teacher", priority: "0.8", changefreq: "monthly" },
      { path: "/service/bece", priority: "0.8", changefreq: "monthly" },
      { path: "/service/home-tuition", priority: "0.8", changefreq: "monthly" },
      { path: "/service/online-tuition", priority: "0.8", changefreq: "monthly" }
    ];
    const courseRoutes = db.courses.map((c) => ({
      path: `/courses/${encodeURIComponent(c.id)}`,
      priority: "0.7",
      changefreq: "weekly"
    }));
    const urlsXml = [...staticRoutes, ...courseRoutes].map(
      (entry) => `  <url>
    <loc>${escapeXml(`${baseUrl}${entry.path}`)}</loc>
    <changefreq>${entry.changefreq}</changefreq>
    <priority>${entry.priority}</priority>
  </url>`
    ).join("\n");
    res.type("application/xml").setHeader("Cache-Control", "public, max-age=3600").send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urlsXml}
</urlset>`);
  });
  app2.get("/.well-known/security.txt", (req, res) => {
    const baseUrl = resolvePublicBaseUrl(req);
    res.type("text/plain; charset=utf-8").setHeader("Cache-Control", "public, max-age=3600").send(
      [
        "Contact: mailto:bhgeduconsult7@gmail.com",
        "Preferred-Languages: en",
        `Canonical: ${baseUrl}/.well-known/security.txt`,
        "Expires: 2027-12-31T23:59:59.000Z"
      ].join("\n") + "\n"
    );
  });
  app2.use("/.well-known", (_req, res) => {
    res.status(404).type("text/plain").send("Not Found");
  });
  app2.use("/api", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
  });
  app2.use((err, req, res, _next) => {
    console.error(`[BHG-SERVER] Unhandled error on ${req.method} ${req.originalUrl}:`, err);
    if (res.headersSent) {
      return;
    }
    const statusCode = err && typeof err === "object" && "status" in err && typeof err.status === "number" ? err.status : 500;
    const message = statusCode >= 400 && statusCode < 500 && err instanceof Error ? err.message : "An unexpected server error occurred. Please try again.";
    res.status(statusCode).json({ error: message });
  });
  return app2;
}
async function createApp() {
  const app2 = createServerlessApp({ serverless: isServerlessEnvironment });
  await hydrateDbFromRemote(true);
  if (process.env.NODE_ENV !== "production" && !isServerlessEnvironment) {
    const vitePkg = "vite";
    const { createServer: createViteServer } = await import(vitePkg);
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app2.use(vite.middlewares);
  } else {
    const distDir = path4.resolve(process.cwd(), "dist");
    if (fs4.existsSync(distDir)) {
      app2.use(express.static(distDir, { index: false }));
    }
    app2.get("/{*splat}", (req, res) => {
      if (/\.(?:js|css|map|png|jpg|jpeg|webp|svg|ico|woff2?|ttf|json|xml|txt)$/i.test(req.path)) {
        res.status(404).type("text/plain").send("Not Found");
        return;
      }
      const indexFile = path4.join(distDir, "index.html");
      if (fs4.existsSync(indexFile)) {
        const baseUrl = resolvePublicBaseUrl(req);
        const cleanPath = req.path === "/" ? "/" : req.path;
        const canonical = `${baseUrl}${cleanPath}`;
        let html = fs4.readFileSync(indexFile, "utf-8");
        const seoInject = `<link rel="canonical" href="${canonical.replace(/"/g, "&quot;")}" />
    <meta property="og:url" content="${canonical.replace(/"/g, "&quot;")}" />`;
        html = html.replace("</head>", `    ${seoInject}
  </head>`);
        res.type("text/html").send(html);
      } else {
        res.status(404).send("Build output not found. Run npm run build.");
      }
    });
  }
  return app2;
}
if (!isServerlessEnvironment) {
  let currentFilePath = "";
  try {
    currentFilePath = fileURLToPath(import.meta.url);
  } catch {
    currentFilePath = "";
  }
  const entryScriptPath = process.argv[1] ? path4.resolve(process.argv[1]) : "";
  if (currentFilePath && entryScriptPath === currentFilePath) {
    const port = Number(process.env.PORT) || 3e3;
    createApp().then((app2) => {
      const httpServer = http.createServer(app2);
      attachClassroomSignaling(httpServer, {
        canUserAccessClassroom: app2.locals.canUserAccessClassroom
      });
      httpServer.listen(port, "0.0.0.0", () => {
        console.log(`B.H.G Education Consult LMS server running on http://0.0.0.0:${port}`);
      });
    }).catch((err) => {
      console.error("Failed to start server:", err);
      process.exit(1);
    });
  }
}

// src/server/vercelEntry.ts
var app = createServerlessApp({ serverless: true });
var vercelEntry_default = app;
export {
  vercelEntry_default as default
};
