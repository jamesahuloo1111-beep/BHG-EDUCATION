import type { Course, ExamDate, LiveChatMessage, LiveSession, RoutineSlot } from '../types/lms.ts';

export const SEED_COURSES: Course[] = [
  {
    id: 'bece-core-math',
    title: 'BECE Core Mathematics Mastery',
    subtitle: 'Complete JHS 1–3 syllabus from Number Bases and Algebraic Expressions to Plane Geometry and Statistics.',
    subject: 'Mathematics',
    level: 'JHS / BECE',
    category: 'core',
    instructorName: 'Emmanuel K. Mensah',
    instructorCredential: 'M.Ed. Mathematics Education · 11 Years BECE Chief Examiner Prep',
    durationWeeks: 12,
    coverKey: 'math',
    outcomes: [
      'Solve linear equations, inequalities, and simultaneous systems with speed and accuracy',
      'Apply geometric theorems for angles, triangles, bearings, and mensuration',
      'Interpret bar charts, pie charts, mean, median, and probability problems in Section B',
      'Master past BECE Section A & Section B timed marking scheme strategies'
    ],
    createdAt: '2026-01-10T09:00:00.000Z',
    modules: [
      {
        id: 'math-mod-1',
        title: 'Module 1: Number Operations & Algebraic Foundations',
        description: 'Build speed with sets, fractions, indices, and linear algebraic manipulation.',
        lessons: [
          {
            id: 'math-les-1',
            title: '1.1 Sets, Venn Diagrams & Two-Set Word Problems',
            type: 'video_lesson',
            durationMinutes: 28,
            isFreePreview: true,
            summary: 'Translate word problems into two-set Venn diagrams and verify n(A ∪ B) = n(A) + n(B) − n(A ∩ B).',
            keyFormulas: [
              'n(U) = n(A ∪ B) + n((A ∪ B)\')',
              'n(A ∪ B) = n(A) + n(B) − n(A ∩ B)',
              'Only A = n(A) − n(A ∩ B)'
            ],
            slides: [
              {
                title: '1. Identify the Universal Set U',
                keyPoint: 'Read the total number of students or items first, and note how many belong to neither set.',
                workedExample: 'In a class of 40 students, 25 study French, 20 study Ga, and 5 study neither. Total in (F ∪ G) = 40 − 5 = 35.'
              },
              {
                title: '2. Solve for the Intersection x',
                keyPoint: 'Let x = n(A ∩ B). Express each "only" region as n(A) − x and n(B) − x before summing.',
                workedExample: '(25 − x) + x + (20 − x) = 35  =>  45 − x = 35  =>  x = 10 students study both.'
              },
              {
                title: '3. Check Every Region Sums to n(U)',
                keyPoint: 'Always add Only A + Both + Only B + Neither to verify your answer matches the total.',
                workedExample: '15 (French only) + 10 (Both) + 10 (Ga only) + 5 (Neither) = 40. Verified.'
              }
            ],
            contentMarkdown: [
              'Venn diagram problems appear in nearly every BECE Section B paper. Precision comes from labeling every region clearly before writing a single equation.',
              'Start by subtracting any elements outside both circles (neither A nor B) from the universal set n(U). That remainder equals n(A ∪ B).',
              'Next, assign x to the overlapping intersection n(A ∩ B). Express the "A only" crescent as n(A) − x, and the "B only" crescent as n(B) − x, then equate the sum of all regions inside the circles to n(A ∪ B).'
            ]
          },
          {
            id: 'math-les-2',
            title: '1.2 Linear Equations, Fractions & Change of Subject',
            type: 'reading',
            durationMinutes: 25,
            summary: 'Eliminate denominators cleanly using the LCM and isolate variables without sign errors.',
            keyFormulas: [
              'ax + b = cx + d  =>  (a − c)x = d − b',
              'Multiply every term by the LCM of denominators first'
            ],
            contentMarkdown: [
              'When solving linear equations with fractions, find the Lowest Common Multiple (LCM) of all denominators and multiply EVERY term on both sides by that LCM.',
              'Watch closely for minus signs in front of a fraction bar: treat the numerator as if wrapped in brackets so −(x − 3) becomes −x + 3.',
              'For change of subject, reverse the order of operations (undo addition/subtraction, then multiplication/division, then powers/roots).'
            ]
          },
          {
            id: 'math-les-3',
            title: '1.3 Checkpoint Quiz: Sets & Algebra',
            type: 'quiz',
            durationMinutes: 15,
            summary: 'Timed 5-question BECE standard assessment covering Venn diagrams, indices, and linear equations.',
            contentMarkdown: [
              'Complete all five questions below. Your score is recorded immediately to your B.H.G student progress report with full step-by-step explanations.'
            ],
            quizQuestions: [
              {
                id: 'mq-1',
                prompt: 'In a class of 50 students, 32 offer Mathematics, 28 offer Science, and 6 offer neither. How many students offer both subjects?',
                options: ['10', '14', '16', '22'],
                correctIndex: 2,
                explanation: 'Students offering at least one = 50 − 6 = 44. Using n(M ∪ S) = 32 + 28 − x = 44 gives 60 − x = 44, so x = 16.'
              },
              {
                id: 'mq-2',
                prompt: 'Solve for x: (2x − 1) / 3 = (x + 2) / 2',
                options: ['x = 4', 'x = 8', 'x = 5', 'x = 2'],
                correctIndex: 1,
                explanation: 'Multiply both sides by 6 (LCM of 3 and 2): 2(2x − 1) = 3(x + 2) => 4x − 2 = 3x + 6 => x = 8.'
              },
              {
                id: 'mq-3',
                prompt: 'Simplify (3^4 × 3^2) / 3^3.',
                options: ['3^3', '3^5', '3^9', '9'],
                correctIndex: 0,
                explanation: 'Add indices in the numerator (4 + 2 = 6), then subtract the denominator index (6 − 3 = 3), giving 3^3 = 27.'
              },
              {
                id: 'mq-4',
                prompt: 'Make r the subject of the formula A = πr^2 (for r > 0).',
                options: ['r = A / π', 'r = √(A / π)', 'r = (√A) / π', 'r = Aπ'],
                correctIndex: 1,
                explanation: 'Divide both sides by π to get r^2 = A / π, then take the positive square root: r = √(A / π).'
              },
              {
                id: 'mq-5',
                prompt: 'Expand and simplify: 3(2y − 5) − 2(y − 4).',
                options: ['4y − 7', '4y − 23', '8y − 7', '4y + 7'],
                correctIndex: 0,
                explanation: '3(2y − 5) = 6y − 15 and −2(y − 4) = −2y + 8. Combining gives (6y − 2y) + (−15 + 8) = 4y − 7.'
              }
            ]
          }
        ]
      },
      {
        id: 'math-mod-2',
        title: 'Module 2: Plane Geometry, Bearings & Mensuration',
        description: 'Master angle properties, triangle theorems, area/volume formulas, and scale bearings.',
        lessons: [
          {
            id: 'math-les-4',
            title: '2.1 Parallel Lines, Polygons & Exterior Angle Theorems',
            type: 'video_lesson',
            durationMinutes: 30,
            summary: 'Use alternate, corresponding, co-interior, and polygon sum formulas to find missing angles.',
            keyFormulas: [
              'Sum of interior angles of an n-sided polygon = (n − 2) × 180°',
              'Sum of exterior angles of any convex polygon = 360°',
              'Each exterior angle of a regular polygon = 360° / n'
            ],
            slides: [
              {
                title: '1. Parallel Line Angle Pairs',
                keyPoint: 'Identify F-angles (corresponding, equal), Z-angles (alternate, equal), and C-angles (co-interior, sum to 180°).',
                workedExample: 'If a transversal cuts parallel lines and one interior angle is 68°, its co-interior partner is 180° − 68° = 112°.'
              },
              {
                title: '2. Polygon Interior vs Exterior Shortcut',
                keyPoint: 'Whenever a question gives the interior angle of a regular polygon, convert to the exterior angle first (180° − interior), then divide 360° by it.',
                workedExample: 'If each interior angle is 144°, exterior angle = 180° − 144° = 36°. Number of sides n = 360° / 36° = 10 (decagon).'
              }
            ],
            contentMarkdown: [
              'Geometry marks in BECE are earned by stating your geometric reason in brackets beside each calculation (e.g., "angles on a straight line", "alternate angles").',
              'For regular polygons, finding the exterior angle first almost always avoids large arithmetic and cuts calculation time in half.'
            ]
          },
          {
            id: 'math-les-5',
            title: '2.2 Mensuration Problem Set (Assignment)',
            type: 'assignment',
            durationMinutes: 35,
            summary: 'Show full working for cylinder volume, sector area, and polygon angles for tutor grading.',
            assignmentPrompt:
              'Solve both parts clearly showing all steps:\n1. A cylindrical water tank has radius 7 cm and height 20 cm. Taking π = 22/7, calculate (a) its curved surface area and (b) its volume in cm³.\n2. The interior angles of a pentagon are x°, (x + 15)°, (2x − 10)°, 110°, and 125°. Find the value of x.',
            contentMarkdown: [
              'Write out your complete step-by-step working in the submission box below. Your B.H.G Mathematics tutor will review your method, units, and accuracy and return written feedback.'
            ]
          }
        ]
      }
    ]
  },
  {
    id: 'bece-integrated-science',
    title: 'Integrated Science & Lab Foundations',
    subtitle: 'Biology, Chemistry, Physics, and Agricultural Science unified around practical observation and BECE Section B.',
    subject: 'Integrated Science',
    level: 'JHS / BECE',
    category: 'core',
    instructorName: 'Dr. Akosua Boateng',
    instructorCredential: 'B.Sc. Biochemistry, PGDE · Senior Science Curriculum Lead',
    durationWeeks: 10,
    coverKey: 'science',
    outcomes: [
      'Explain cell structure, osmosis, photosynthesis, and human circulatory/respiratory systems',
      'Balance simple chemical equations and distinguish acids, bases, and neutralization salts',
      'Apply Ohm’s law, work-energy equations, and density measurements in lab scenarios',
      'Answer structured agricultural & environmental science practical questions'
    ],
    createdAt: '2026-01-14T10:00:00.000Z',
    modules: [
      {
        id: 'sci-mod-1',
        title: 'Module 1: Living Cells, Photosynthesis & Matter',
        description: 'Connect plant vascular structure, cellular energy, and chemical properties of matter.',
        lessons: [
          {
            id: 'sci-les-1',
            title: '1.1 Plant & Animal Cells, Xylem & Phloem Transport',
            type: 'video_lesson',
            durationMinutes: 26,
            isFreePreview: true,
            summary: 'Compare plant vs animal organelles and trace how xylem and phloem move water and sugars.',
            keyFormulas: [
              'Photosynthesis: 6CO₂ + 6H₂O —(light, chlorophyll)→ C₆H₁₂O₆ + 6O₂',
              'Aerobic Respiration: C₆H₁₂O₆ + 6O₂ → 6CO₂ + 6H₂O + Energy (ATP)'
            ],
            slides: [
              {
                title: '1. Organelles Unique to Plant Cells',
                keyPoint: 'Plant cells possess a rigid cellulose cell wall, chloroplasts for photosynthesis, and a large central vacuole.',
                workedExample: 'When placed in pure water, a plant cell becomes turgid without bursting because the cell wall resists outward pressure.'
              },
              {
                title: '2. Vascular Bundles: Xylem vs Phloem',
                keyPoint: 'Xylem transports water and mineral salts upward from roots to leaves; Phloem translocates manufactured sugars in both directions.',
                workedExample: 'Ringing (girdling) a stem removes the phloem bark and stops sugar flow to roots while xylem water flow continues.'
              }
            ],
            contentMarkdown: [
              'Every living organism is built from cells. In examinations, compare plant and animal cells by listing shared structures (nucleus, cytoplasm, cell membrane, mitochondria) separately from plant-only features (cell wall, chloroplast, permanent large vacuole).',
              'Xylem vessels are dead hollow tubes strengthened with lignin for upward transpiration pull, whereas phloem sieve tubes are living cells that carry sucrose from leaves to growing buds and storage roots.'
            ]
          },
          {
            id: 'sci-les-2',
            title: '1.2 Acids, Bases, Indicators & Neutralization',
            type: 'reading',
            durationMinutes: 22,
            summary: 'Identify pH ranges, litmus behavior, and salt + water products of neutralization reactions.',
            keyFormulas: [
              'Acid + Base → Salt + Water',
              'HCl(aq) + NaOH(aq) → NaCl(aq) + H₂O(l)'
            ],
            contentMarkdown: [
              'Acids taste sour, turn blue litmus paper red, and have a pH below 7. Bases (alkalis when soluble in water) feel soapy, turn red litmus blue, and have a pH above 7.',
              'Neutralization occurs when an acid reacts with a base to form a salt and water—used practically when treating acidic farm soils with slaked lime (calcium hydroxide) or soothing indigestion with magnesium hydroxide.'
            ]
          },
          {
            id: 'sci-les-3',
            title: '1.3 Science Assessment Quiz',
            type: 'quiz',
            durationMinutes: 15,
            summary: 'Check mastery of cellular organelles, vascular transport, and acid-base chemistry.',
            contentMarkdown: ['Answer all five questions carefully. Explanations appear immediately after submission.'],
            quizQuestions: [
              {
                id: 'sq-1',
                prompt: 'Which organelle is responsible for releasing energy during aerobic respiration?',
                options: ['Chloroplast', 'Mitochondrion', 'Cell wall', 'Vacuole'],
                correctIndex: 1,
                explanation: 'Mitochondria are the powerhouse of both plant and animal cells where glucose reacts with oxygen to release ATP energy.'
              },
              {
                id: 'sq-2',
                prompt: 'Which tissue transports dissolved mineral salts from the roots to the leaves of a flowering plant?',
                options: ['Phloem', 'Epidermis', 'Xylem', 'Cambium'],
                correctIndex: 2,
                explanation: 'Xylem conducts water and dissolved mineral salts upward from the root hairs to the leaves.'
              },
              {
                id: 'sq-3',
                prompt: 'A solution turns red litmus paper blue and has a pH of 11. The solution is:',
                options: ['Strongly acidic', 'Neutral', 'Alkaline (basic)', 'An organic ester'],
                correctIndex: 2,
                explanation: 'pH values above 7 are basic/alkaline, and alkalis turn red litmus paper blue.'
              },
              {
                id: 'sq-4',
                prompt: 'What are the products when hydrochloric acid reacts completely with sodium hydroxide?',
                options: ['Sodium chloride and hydrogen gas', 'Sodium chloride and water', 'Sodium carbonate and water', 'Chlorine gas and water'],
                correctIndex: 1,
                explanation: 'Neutralization between an acid and a metal hydroxide always produces a salt (NaCl) and water (H₂O).'
              }
            ]
          }
        ]
      }
    ]
  },
  {
    id: 'bece-english-mastery',
    title: 'English Language, Comprehension & Essay Craft',
    subtitle: 'Elevate grammar, concord, formal/informal letter structure, and vivid narrative composition for BECE & SHS.',
    subject: 'English Language',
    level: 'JHS / BECE',
    category: 'core',
    instructorName: 'Grace Osei-Tutu',
    instructorCredential: 'M.A. Applied Linguistics · Literature & Rhetoric Specialist',
    durationWeeks: 10,
    coverKey: 'english',
    outcomes: [
      'Write high-scoring formal letters, articles, and narrative essays with clear paragraphing',
      'Eliminate subject-verb concord and tense sequence errors in objective tests',
      'Answer inference and literary device questions accurately in comprehension passages'
    ],
    createdAt: '2026-01-18T11:00:00.000Z',
    modules: [
      {
        id: 'eng-mod-1',
        title: 'Module 1: Grammar, Concord & Formal Composition',
        description: 'Build impeccable sentence mechanics and persuasive formal writing structure.',
        lessons: [
          {
            id: 'eng-les-1',
            title: '1.1 Rules of Concord & Subject-Verb Agreement',
            type: 'video_lesson',
            durationMinutes: 24,
            isFreePreview: true,
            summary: 'Navigate collective nouns, "neither...nor", and intervening prepositional phrases without error.',
            keyFormulas: [
              'Neither the teacher nor the students WERE late (verb agrees with nearest subject)',
              'Each of the candidates HAS an index number (indefinite singular subject)'
            ],
            slides: [
              {
                title: '1. Ignore Distracting Prepositional Phrases',
                keyPoint: 'Find the true head noun before "of" or "along with". Phrases like "as well as" do not make a singular subject plural.',
                workedExample: '"The Headmaster, together with his assistants, IS inspecting the hall." ("Headmaster" is singular).'
              },
              {
                title: '2. Proximity Rule for Either/Or & Neither/Nor',
                keyPoint: 'The verb agrees with the subject closest to the verb.',
                workedExample: '"Either the prefects or the captain HAS the key." vs "Either the captain or the prefects HAVE the key."'
              }
            ],
            contentMarkdown: [
              'Subject-verb agreement is the most tested grammar rule in Ghanaian national examinations. Always strip away phrases set off by commas or beginning with "with", "together with", or "as well as" when choosing your verb.',
              'Indefinite pronouns such as "each", "everybody", "anyone", and "neither" always take singular verbs.'
            ]
          },
          {
            id: 'eng-les-2',
            title: '1.2 Formal Letter Architecture & Essay Workshop (Assignment)',
            type: 'assignment',
            durationMinutes: 40,
            summary: 'Draft a structured formal letter applying proper salutation, heading, body paragraphs, and subscription.',
            assignmentPrompt:
              'Write a formal letter (180–250 words) to the Director of Education in your district proposing two practical improvements to promote digital literacy and science learning in Junior High Schools.',
            contentMarkdown: [
              'Include your writer’s address and date, the recipient’s official title and address, a clear underlined or capitalized heading, three focused body paragraphs, and "Yours faithfully," followed by your signature and full name.'
            ]
          },
          {
            id: 'eng-les-3',
            title: '1.3 Grammar & Usage Checkpoint Quiz',
            type: 'quiz',
            durationMinutes: 12,
            summary: 'Test your precision on concord, conditional clauses, and vocabulary in context.',
            contentMarkdown: ['Select the option that best completes each sentence.'],
            quizQuestions: [
              {
                id: 'eq-1',
                prompt: 'Each of the shortlisted scholars _____ awarded a full tuition bursary.',
                options: ['were', 'was', 'have been', 'are'],
                correctIndex: 1,
                explanation: '"Each" is singular, so it requires the singular verb "was".'
              },
              {
                id: 'eq-2',
                prompt: 'Neither Kwame nor his sisters _____ arrived for the morning briefing.',
                options: ['has', 'is', 'have', 'was'],
                correctIndex: 2,
                explanation: 'With "neither...nor", the verb agrees with the nearer subject ("sisters", plural), so "have" is correct.'
              },
              {
                id: 'eq-3',
                prompt: 'Which subscription is correct at the end of a formal letter beginning with "Dear Sir/Madam,"?',
                options: ['Yours sincerely,', 'Yours affectionately,', 'Yours faithfully,', 'Your loving student,'],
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
    id: 'computing-digital-literacy',
    title: 'Computing, Algorithms & Digital Literacy',
    subtitle: 'Foundational programming logic, spreadsheet formulas, hardware architecture, and safe online collaboration.',
    subject: 'Computing',
    level: 'Upper Primary',
    category: 'elective',
    instructorName: 'Samuel Adjei-Mensah',
    instructorCredential: 'B.Sc. Computer Science · STEM & EdTech Coordinator',
    durationWeeks: 8,
    coverKey: 'computing',
    outcomes: [
      'Design step-by-step flowcharts and pseudocode algorithms using loops and conditionals',
      'Use spreadsheet functions (SUM, AVERAGE, IF) to analyze student mark sheets',
      'Identify CPU, RAM, storage, and safe cybersecurity habits'
    ],
    createdAt: '2026-01-20T09:30:00.000Z',
    modules: [
      {
        id: 'comp-mod-1',
        title: 'Module 1: Computational Thinking & Spreadsheets',
        description: 'Turn everyday tasks into clear algorithms and build real spreadsheet formulas.',
        lessons: [
          {
            id: 'comp-les-1',
            title: '1.1 Decomposition, Flowcharts & Conditional Logic',
            type: 'video_lesson',
            durationMinutes: 22,
            isFreePreview: true,
            summary: 'Break problems down and represent decisions using standard flowchart symbols.',
            keyFormulas: [
              'Oval = Start / Stop',
              'Parallelogram = Input / Output',
              'Rectangle = Process',
              'Diamond = Decision (Yes / No)'
            ],
            slides: [
              {
                title: '1. What Makes a Good Algorithm?',
                keyPoint: 'An algorithm must have unambiguous steps, clear inputs, a finite number of operations, and a defined output.',
                workedExample: 'To grade a quiz: Input score → Is score ≥ 50? → If Yes, Output "Pass"; Else, Output "Review".'
              }
            ],
            contentMarkdown: [
              'Before writing code in Python or Scratch, computer scientists map out logic with flowcharts. Diamonds represent branches where a condition evaluates to True or False.',
              'Decomposition means splitting a large challenge—like building a school attendance tracker—into smaller, testable parts.'
            ]
          },
          {
            id: 'comp-les-2',
            title: '1.2 Computing Fundamentals Quiz',
            type: 'quiz',
            durationMinutes: 10,
            summary: 'Verify flowchart symbols, memory types, and spreadsheet formula syntax.',
            contentMarkdown: ['Answer each question to earn credit for this lesson.'],
            quizQuestions: [
              {
                id: 'cq-1',
                prompt: 'Which flowchart shape is used to represent a Yes/No decision step?',
                options: ['Rectangle', 'Oval', 'Diamond', 'Circle'],
                correctIndex: 2,
                explanation: 'A diamond symbol represents a branching decision or condition in a flowchart.'
              },
              {
                id: 'cq-2',
                prompt: 'Which spreadsheet formula calculates the average of cells B2 through B6?',
                options: ['=SUM(B2:B6)', '=AVERAGE(B2:B6)', '=MEAN(B2-B6)', '=COUNT(B2:B6)'],
                correctIndex: 1,
                explanation: '=AVERAGE(B2:B6) returns the arithmetic mean of the cell range B2 to B6.'
              },
              {
                id: 'cq-3',
                prompt: 'Which type of memory loses its contents when the computer is switched off?',
                options: ['SSD', 'ROM', 'RAM', 'Hard Disk Drive'],
                correctIndex: 2,
                explanation: 'RAM (Random Access Memory) is volatile primary memory and clears when power is turned off.'
              }
            ]
          }
        ]
      }
    ]
  },
  {
    id: 'wassce-elective-math',
    title: 'WASSCE Elective Mathematics & Calculus',
    subtitle: 'Rigorous Senior High School preparation covering Differentiation, Integration, Vectors, and Probability.',
    subject: 'Elective Mathematics',
    level: 'SHS / WASSCE',
    category: 'elective',
    shsProgramme: 'Science',
    instructorName: 'Emmanuel K. Mensah',
    instructorCredential: 'M.Ed. Mathematics Education · Senior WASSCE Examiner Prep',
    durationWeeks: 14,
    coverKey: 'math',
    outcomes: [
      'Differentiate polynomials, products, quotients, and composite functions cleanly',
      'Find stationary points, gradients of tangents/normals, and rates of change',
      'Resolve 2D vectors, scalar products, and probability distributions under WASSCE conditions'
    ],
    createdAt: '2026-01-22T08:00:00.000Z',
    modules: [
      {
        id: 'emath-mod-1',
        title: 'Module 1: Differential Calculus & Applications',
        description: 'Master first principles, power rule, chain rule, and optimization.',
        lessons: [
          {
            id: 'emath-les-1',
            title: '1.1 Differentiation Rules & Stationary Points',
            type: 'video_lesson',
            durationMinutes: 35,
            isFreePreview: true,
            summary: 'Find dy/dx, locate turning points where dy/dx = 0, and classify maxima vs minima via d²y/dx².',
            keyFormulas: [
              'd/dx (axⁿ) = anxⁿ⁻¹',
              'Stationary point: dy/dx = 0',
              'd²y/dx² < 0 → Local Maximum; d²y/dx² > 0 → Local Minimum'
            ],
            slides: [
              {
                title: '1. Tangent & Normal Gradients',
                keyPoint: 'At x = a, gradient of tangent m₁ = dy/dx. Gradient of normal m₂ = −1 / m₁.',
                workedExample: 'For y = x³ − 3x, dy/dx = 3x² − 3. Setting 3x² − 3 = 0 gives turning points at x = 1 and x = −1.'
              }
            ],
            contentMarkdown: [
              'Calculus forms the backbone of WASSCE Elective Mathematics Paper 2. Always verify whether a question asks for the x-coordinate only or the full coordinates (x, y) of a stationary point.',
              'Use the second derivative test d²y/dx² wherever polynomials are smooth—it is faster and less error-prone than a sign table.'
            ]
          },
          {
            id: 'emath-les-2',
            title: '1.2 Calculus Mastery Quiz',
            type: 'quiz',
            durationMinutes: 15,
            summary: 'Assess derivatives, tangent gradients, and stationary point classification.',
            contentMarkdown: ['Work each derivative on paper before selecting your answer.'],
            quizQuestions: [
              {
                id: 'emq-1',
                prompt: 'If y = 4x³ − 5x + 7, find dy/dx.',
                options: ['12x² − 5', '12x² + 7', '4x² − 5', '12x³ − 5'],
                correctIndex: 0,
                explanation: 'Differentiating term by term gives 3·4x² − 5 + 0 = 12x² − 5.'
              },
              {
                id: 'emq-2',
                prompt: 'Find the gradient of the curve y = 2x² − 3x at the point where x = 2.',
                options: ['2', '5', '8', '11'],
                correctIndex: 1,
                explanation: 'dy/dx = 4x − 3. At x = 2, dy/dx = 4(2) − 3 = 5.'
              },
              {
                id: 'emq-3',
                prompt: 'At a stationary point, d²y/dx² = −6. What is the nature of the turning point?',
                options: ['Local minimum', 'Local maximum', 'Point of inflection', 'Vertical asymptote'],
                correctIndex: 1,
                explanation: 'Because the second derivative is negative (−6 < 0), the curve is concave down, indicating a local maximum.'
              }
            ]
          }
        ]
      }
    ]
  },
  {
    id: 'upper-primary-foundations',
    title: 'Upper Primary Quantitative & Verbal Mastery',
    subtitle: 'Build rock-solid arithmetic fluency, reading comprehension, and logical reasoning for Basic 4–6 scholars.',
    subject: 'Core Foundations',
    level: 'Upper Primary',
    category: 'core',
    instructorName: 'Grace Osei-Tutu',
    instructorCredential: 'M.A. Applied Linguistics · Primary & JHS Transition Lead',
    durationWeeks: 8,
    coverKey: 'campus',
    outcomes: [
      'Master fractions, percentages, ratios, and multi-step word problems with confidence',
      'Read passages actively to summarize main ideas and infer vocabulary meanings',
      'Prepare smoothly for transition into Junior High School'
    ],
    createdAt: '2026-01-25T10:00:00.000Z',
    modules: [
      {
        id: 'prim-mod-1',
        title: 'Module 1: Ratios, Fractions & Active Reading',
        description: 'Clear visual strategies for proportions and comprehension.',
        lessons: [
          {
            id: 'prim-les-1',
            title: '1.1 Ratios, Sharing & Percentage Conversions',
            type: 'video_lesson',
            durationMinutes: 20,
            isFreePreview: true,
            summary: 'Divide quantities in given ratios and convert seamlessly between fractions, decimals, and percentages.',
            keyFormulas: [
              'Part = (Individual Ratio / Total Ratio Parts) × Total Quantity',
              'Percentage = (Part / Whole) × 100%'
            ],
            contentMarkdown: [
              'When sharing an amount in a ratio such as 2 : 3, first add the ratio parts (2 + 3 = 5 parts) to find the value of one single part.',
              'Multiplying each person’s share by the value of one part guarantees your final shares add back up to the total.'
            ]
          },
          {
            id: 'prim-les-2',
            title: '1.2 Primary Foundations Quiz',
            type: 'quiz',
            durationMinutes: 10,
            summary: 'Quick check on ratios, fractions, and percentages.',
            contentMarkdown: ['Try all three questions below!'],
            quizQuestions: [
              {
                id: 'pq-1',
                prompt: 'Share GHS 150 between Ama and Kofi in the ratio 2 : 3. How much does Kofi receive?',
                options: ['GHS 60', 'GHS 75', 'GHS 90', 'GHS 100'],
                correctIndex: 2,
                explanation: 'Total parts = 2 + 3 = 5. One part = 150 ÷ 5 = GHS 30. Kofi gets 3 × 30 = GHS 90.'
              },
              {
                id: 'pq-2',
                prompt: 'Convert 3/4 into a percentage.',
                options: ['34%', '65%', '75%', '80%'],
                correctIndex: 2,
                explanation: '(3 / 4) × 100% = 75%.'
              }
            ]
          }
        ]
      }
    ]
  },
  {
    id: 'upper-primary-science-owop',
    title: 'Upper Primary Integrated Science & OWOP',
    subtitle: 'Core Basic 4–6 exploration of living systems, weather, matter, civic values, and our natural environment.',
    subject: 'Integrated Science & OWOP',
    level: 'Upper Primary',
    category: 'core',
    instructorName: 'Dr. Akosua Boateng',
    instructorCredential: 'B.Sc. Biochemistry, PGDE · Primary & JHS Science Lead',
    durationWeeks: 8,
    coverKey: 'science',
    outcomes: [
      'Describe states of matter, simple mixtures, and energy forms in daily life',
      'Explain parts of a flowering plant and personal/environmental hygiene practices',
      'Connect Ghanaian civic heritage and stewardship in Our World Our People'
    ],
    createdAt: '2026-01-26T09:00:00.000Z',
    modules: [
      {
        id: 'upsci-mod-1',
        title: 'Module 1: Matter, Plants & Our Environment',
        description: 'Core scientific inquiry and environmental awareness for Upper Primary learners.',
        lessons: [
          {
            id: 'upsci-les-1',
            title: '1.1 States of Matter & Reversible Changes',
            type: 'video_lesson',
            durationMinutes: 20,
            isFreePreview: true,
            summary: 'Compare solids, liquids, and gases and trace evaporation and condensation.',
            keyFormulas: ['Melting: Solid → Liquid', 'Evaporation: Liquid → Gas'],
            contentMarkdown: [
              'Everything around us is made of matter, which exists primarily as solids, liquids, or gases depending on how tightly its particles are packed.',
              'Heating ice turns it into liquid water (melting), and further heating creates water vapour (evaporation).'
            ]
          },
          {
            id: 'upsci-les-2',
            title: '1.2 Primary Science & OWOP Quiz',
            type: 'quiz',
            durationMinutes: 10,
            summary: 'Quick checkpoint on states of matter and plant nutrition.',
            contentMarkdown: ['Answer each question carefully.'],
            quizQuestions: [
              {
                id: 'upsq-1',
                prompt: 'Which process changes liquid water into water vapour when heated?',
                options: ['Freezing', 'Evaporation', 'Condensation', 'Melting'],
                correctIndex: 1,
                explanation: 'Evaporation turns liquid water into vapour at the surface when heated.'
              },
              {
                id: 'upsq-2',
                prompt: 'Which part of a plant absorbs water and mineral salts from the soil?',
                options: ['Petals', 'Roots', 'Stem', 'Seeds'],
                correctIndex: 1,
                explanation: 'Roots anchor the plant and absorb water and dissolved minerals from the soil.'
              }
            ]
          }
        ]
      }
    ]
  },
  {
    id: 'upper-primary-creative-french',
    title: 'Upper Primary Creative Arts, French & R.M.E',
    subtitle: 'Elective enrichment in visual composition, conversational French greetings, and moral values for Basic 4–6.',
    subject: 'Creative Arts, French & R.M.E',
    level: 'Upper Primary',
    category: 'elective',
    instructorName: 'Grace Osei-Tutu',
    instructorCredential: 'M.A. Applied Linguistics · Primary & JHS Transition Lead',
    durationWeeks: 8,
    coverKey: 'english',
    outcomes: [
      'Hold everyday French introductions and number conversations confidently',
      'Apply rhythm, colour harmony, and Ghanaian craft traditions in Creative Arts',
      'Reflect on integrity, obedience, and community responsibility in R.M.E'
    ],
    createdAt: '2026-01-27T09:00:00.000Z',
    modules: [
      {
        id: 'upel-mod-1',
        title: 'Module 1: French Foundations & Moral Values',
        description: 'Practical elective skills for expressive Primary scholars.',
        lessons: [
          {
            id: 'upel-les-1',
            title: '1.1 French Greetings, Numbers & Classroom Expressions',
            type: 'video_lesson',
            durationMinutes: 20,
            isFreePreview: true,
            summary: 'Greet elders and classmates in French and count from 1 to 30 accurately.',
            keyFormulas: ['Bonjour = Good morning / Hello', 'Comment tu t’appelles? = What is your name?'],
            contentMarkdown: [
              'French opens doors across West Africa. Begin every conversation politely with "Bonjour" in the morning and "Bonsoir" in the evening.',
              'To introduce yourself, say "Je m’appelle..." followed by your name.'
            ]
          },
          {
            id: 'upel-les-2',
            title: '1.2 Primary Electives Checkpoint Quiz',
            type: 'quiz',
            durationMinutes: 10,
            summary: 'Check your mastery of introductory French and R.M.E principles.',
            contentMarkdown: ['Select the best response for each prompt.'],
            quizQuestions: [
              {
                id: 'upeq-1',
                prompt: 'How do you say "Thank you very much" in French?',
                options: ['Bonjour', 'Merci beaucoup', 'Au revoir', 'S’il vous plaît'],
                correctIndex: 1,
                explanation: '"Merci beaucoup" means "Thank you very much".'
              },
              {
                id: 'upeq-2',
                prompt: 'Which quality promotes peaceful coexistence in both school and home communities?',
                options: ['Honesty and respect', 'Boasting', 'Selfishness', 'Gossip'],
                correctIndex: 0,
                explanation: 'Honesty and mutual respect build trust across families and classrooms.'
              }
            ]
          }
        ]
      }
    ]
  },
  {
    id: 'bece-social-studies',
    title: 'BECE Social Studies & Citizenship',
    subtitle: 'Core JHS 1–3 syllabus covering environment, governance, national development, and Section B essay framing.',
    subject: 'Social Studies',
    level: 'JHS / BECE',
    category: 'core',
    instructorName: 'Grace Osei-Tutu',
    instructorCredential: 'M.A. Applied Linguistics · Humanities & Exam Strategy Lead',
    durationWeeks: 10,
    coverKey: 'campus',
    outcomes: [
      'Analyze environmental conservation, citizenship rights, and constitutional governance',
      'Structure clear, high-scoring BECE Section B essays with real Ghanaian examples',
      'Connect economic production and entrepreneurship to national growth'
    ],
    createdAt: '2026-01-28T09:00:00.000Z',
    modules: [
      {
        id: 'jsoc-mod-1',
        title: 'Module 1: Environment, Governance & Citizenship',
        description: 'Key core themes tested in BECE Social Studies Papers 1 and 2.',
        lessons: [
          {
            id: 'jsoc-les-1',
            title: '1.1 Rights, Responsibilities & Democratic Governance',
            type: 'video_lesson',
            durationMinutes: 25,
            isFreePreview: true,
            summary: 'Distinguish fundamental human rights from civic duties under Ghana’s 1992 Constitution.',
            keyFormulas: ['Arms of Government: Executive, Legislature, Judiciary'],
            contentMarkdown: [
              'Every right carries a matching civic responsibility—paying taxes, protecting public property, and obeying lawful authority keep communities thriving.',
              'Separation of powers ensures the Executive, Legislature, and Judiciary check and balance one another.'
            ]
          },
          {
            id: 'jsoc-les-2',
            title: '1.2 Social Studies Checkpoint Quiz',
            type: 'quiz',
            durationMinutes: 12,
            summary: 'Test core civic governance and environmental management concepts.',
            contentMarkdown: ['Answer each question carefully.'],
            quizQuestions: [
              {
                id: 'jsq-1',
                prompt: 'Which arm of government is primarily responsible for making laws in Ghana?',
                options: ['The Judiciary', 'The Legislature (Parliament)', 'The Electoral Commission', 'The Civil Service'],
                correctIndex: 1,
                explanation: 'Parliament (the Legislature) debates and passes bills into law.'
              },
              {
                id: 'jsq-2',
                prompt: 'Which practice helps prevent soil erosion on sloping farmland?',
                options: ['Bush burning', 'Contour ploughing and terracing', 'Overgrazing', 'Deforestation'],
                correctIndex: 1,
                explanation: 'Contour ploughing slows surface runoff and conserves topsoil.'
              }
            ]
          }
        ]
      }
    ]
  },
  {
    id: 'bece-computing-ict',
    title: 'BECE Computing, ICT & Digital Citizenship',
    subtitle: 'JHS Elective & Practical preparation covering hardware, spreadsheets, binary logic, and web productivity.',
    subject: 'Computing & ICT',
    level: 'JHS / BECE',
    category: 'elective',
    instructorName: 'Samuel Adjei-Mensah',
    instructorCredential: 'B.Sc. Computer Science · STEM & EdTech Coordinator',
    durationWeeks: 10,
    coverKey: 'computing',
    outcomes: [
      'Convert between binary and denary numbers and trace logic gates cleanly',
      'Apply Excel formulas (=SUM, =AVERAGE, =IF) to BECE practical scenario questions',
      'Demonstrate safe digital citizenship, file management, and network topologies'
    ],
    createdAt: '2026-01-29T09:00:00.000Z',
    modules: [
      {
        id: 'jict-mod-1',
        title: 'Module 1: Binary Systems, Spreadsheets & Networks',
        description: 'Practical ICT skills aligned to the NaCCA JHS Computing syllabus.',
        lessons: [
          {
            id: 'jict-les-1',
            title: '1.1 Binary Number Conversions & Spreadsheet Logic',
            type: 'video_lesson',
            durationMinutes: 25,
            isFreePreview: true,
            summary: 'Convert base-10 numbers to binary and write conditional =IF spreadsheet formulas.',
            keyFormulas: ['=IF(B2>=50, "Pass", "Review")', 'Binary place values: 128, 64, 32, 16, 8, 4, 2, 1'],
            contentMarkdown: [
              'Computers store all instructions and numbers in binary (0s and 1s). To convert 13 into binary, break it into powers of two: 8 + 4 + 1 = 1101₂.',
              'Spreadsheet functions always start with an equals sign (=) and reference cell ranges cleanly using colons.'
            ]
          },
          {
            id: 'jict-les-2',
            title: '1.2 JHS Computing Quiz',
            type: 'quiz',
            durationMinutes: 12,
            summary: 'Verify binary conversion and spreadsheet formula syntax.',
            contentMarkdown: ['Choose the best answer for each question.'],
            quizQuestions: [
              {
                id: 'jicq-1',
                prompt: 'What is the binary equivalent of the decimal number 10?',
                options: ['1001₂', '1010₂', '1100₂', '1011₂'],
                correctIndex: 1,
                explanation: '10 = 8 + 2 = (1×8) + (0×4) + (1×2) + (0×1) = 1010₂.'
              },
              {
                id: 'jicq-2',
                prompt: 'Which symbol must precede every formula in Microsoft Excel or Google Sheets?',
                options: ['#', '@', '=', '$'],
                correctIndex: 2,
                explanation: 'Every spreadsheet formula begins with the equals sign (=).'
              }
            ]
          }
        ]
      }
    ]
  },
  {
    id: 'bece-career-tech-rme',
    title: 'BECE Career Tech, R.M.E & French Electives',
    subtitle: 'Structured BECE electives covering Career Technology, Religious & Moral Education, and French.',
    subject: 'Career Tech, R.M.E & French',
    level: 'JHS / BECE',
    category: 'elective',
    instructorName: 'Grace Osei-Tutu',
    instructorCredential: 'M.A. Applied Linguistics · BECE Electives Coordinator',
    durationWeeks: 10,
    coverKey: 'english',
    outcomes: [
      'Identify workshop safety rules, materials, and technical sketching principles in Career Technology',
      'Compare major religious moral teachings, rites of passage, and ethical decision-making in R.M.E',
      'Write concise BECE French comprehension and guided composition responses'
    ],
    createdAt: '2026-01-30T09:00:00.000Z',
    modules: [
      {
        id: 'jct-mod-1',
        title: 'Module 1: Career Tech Design, R.M.E & French',
        description: 'High-yield elective preparation for BECE candidates.',
        lessons: [
          {
            id: 'jct-les-1',
            title: '1.1 Rites of Passage, Workshop Safety & French Verbs',
            type: 'video_lesson',
            durationMinutes: 24,
            isFreePreview: true,
            summary: 'Master key definitions across R.M.E ethics, Career Tech tools, and present-tense French verbs.',
            keyFormulas: ['être (to be): je suis, tu es, il/elle est', 'Orthographic projection: Front, Plan, End view'],
            contentMarkdown: [
              'In R.M.E Section B, always support moral principles with clear practical benefits to family and national harmony.',
              'In Career Technology, workshop safety begins with wearing protective goggles, keeping tools organized, and selecting the right measuring tool for wood, metal, or fabric.'
            ]
          },
          {
            id: 'jct-les-2',
            title: '1.2 JHS Electives Checkpoint Quiz',
            type: 'quiz',
            durationMinutes: 12,
            summary: 'Assess R.M.E, Career Technology, and French grammar essentials.',
            contentMarkdown: ['Select the correct answer for each item.'],
            quizQuestions: [
              {
                id: 'jctq-1',
                prompt: 'Which instrument is best for checking whether a wooden corner is a true 90° right angle?',
                options: ['Try square', 'Chisel', 'Mallet', 'G-clamp'],
                correctIndex: 0,
                explanation: 'A try square tests 90° squareness on timber and sheet materials.'
              },
              {
                id: 'jctq-2',
                prompt: 'Complete the French sentence: "Nous _____ élèves à B.H.G."',
                options: ['suis', 'es', 'sommes', 'sont'],
                correctIndex: 2,
                explanation: 'The first-person plural conjugation of être with "Nous" is "sommes".'
              }
            ]
          }
        ]
      }
    ]
  },
  {
    id: 'wassce-core-math-english',
    title: 'WASSCE Core Mathematics & English Language',
    subtitle: 'Essential WAEC Core preparation across Trigonometry, Statistics, Logarithms, Concord, and Essay Comprehension.',
    subject: 'Core Mathematics & English',
    level: 'SHS / WASSCE',
    category: 'core',
    instructorName: 'Emmanuel K. Mensah',
    instructorCredential: 'M.Ed. Mathematics Education · Senior WASSCE Examiner Prep',
    durationWeeks: 14,
    coverKey: 'math',
    outcomes: [
      'Solve WASSCE Core Math questions on surds, circle theorems, trigonometry, and cumulative frequency',
      'Write distinction-grade argumentative essays, speeches, and concise summary answers',
      'Eliminate common Paper 1 objective and Paper 2 theory traps under strict timing'
    ],
    createdAt: '2026-01-31T09:00:00.000Z',
    modules: [
      {
        id: 'wcore1-mod-1',
        title: 'Module 1: Surds, Circle Theorems & Summary Writing',
        description: 'High-impact WAEC Core Mathematics and English Language mastery.',
        lessons: [
          {
            id: 'wcore1-les-1',
            title: '1.1 Circle Theorems & Surds Simplification',
            type: 'video_lesson',
            durationMinutes: 32,
            isFreePreview: true,
            summary: 'Apply angle at the centre = 2× angle at circumference and rationalize surd denominators.',
            keyFormulas: [
              'Opposite angles of a cyclic quadrilateral sum to 180°',
              'a / (√b + √c) → multiply top & bottom by conjugate (√b − √c)'
            ],
            contentMarkdown: [
              'Circle theorems appear almost every year in WASSCE Core Mathematics Paper 2. Always label the centre O, radii (creating isosceles triangles), and cyclic quadrilaterals first.',
              'For English Language summary writing, lift no full sentences verbatim—state each core idea in one direct, grammatical sentence.'
            ]
          },
          {
            id: 'wcore1-les-2',
            title: '1.2 WASSCE Core Math & English Quiz',
            type: 'quiz',
            durationMinutes: 15,
            summary: 'Check surd rationalization, circle theorems, and English summary rules.',
            contentMarkdown: ['Work through each problem carefully.'],
            quizQuestions: [
              {
                id: 'wc1q-1',
                prompt: 'In a cyclic quadrilateral ABCD, ∠A = 74°. What is the measure of the opposite angle ∠C?',
                options: ['74°', '90°', '106°', '148°'],
                correctIndex: 2,
                explanation: 'Opposite angles of a cyclic quadrilateral are supplementary: 180° − 74° = 106°.'
              },
              {
                id: 'wc1q-2',
                prompt: 'Simplify √48 into its simplest surd form.',
                options: ['2√12', '4√3', '3√4', '6√2'],
                correctIndex: 1,
                explanation: '√48 = √(16 × 3) = 4√3.'
              }
            ]
          }
        ]
      }
    ]
  },
  {
    id: 'wassce-core-science-social',
    title: 'WASSCE Core General Science & Social Studies',
    subtitle: 'Compulsory SHS Core mastery covering Genetics, Stoichiometry, Mechanics, National Economy, and Governance.',
    subject: 'General Science & Social Studies',
    level: 'SHS / WASSCE',
    category: 'core',
    instructorName: 'Dr. Akosua Boateng',
    instructorCredential: 'B.Sc. Biochemistry, PGDE · Senior WAEC Science Lead',
    durationWeeks: 14,
    coverKey: 'science',
    outcomes: [
      'Calculate mole ratios, molarity, power, and Mendelian genetic crosses for WASSCE Paper 2 & 3',
      'Analyze Ghana’s socioeconomic development, rule of law, and sustainable resource policy',
      'Excel in WAEC General Science Test of Practical Work (Paper 3)'
    ],
    createdAt: '2026-02-01T09:00:00.000Z',
    modules: [
      {
        id: 'wcore2-mod-1',
        title: 'Module 1: Mole Concept, Kinematics & National Development',
        description: 'Unified WAEC Core General Science & Social Studies examination readiness.',
        lessons: [
          {
            id: 'wcore2-les-1',
            title: '1.1 The Mole Concept, Energy & Sustainable Development',
            type: 'video_lesson',
            durationMinutes: 30,
            isFreePreview: true,
            summary: 'Relate moles n = m/M, mechanical kinetic energy KE = ½mv², and Social Studies economic indicators.',
            keyFormulas: ['n = mass / molar mass', 'KE = ½mv²', 'PE = mgh'],
            contentMarkdown: [
              'In WASSCE General Science, stoichiometry connects mass, molar mass, and balanced chemical equations using simple whole-number mole ratios.',
              'In Social Studies, distinguish between economic growth (GDP increase) and holistic national development (education, healthcare, infrastructure, and civic equity).'
            ]
          },
          {
            id: 'wcore2-les-2',
            title: '1.2 Core Science & Social Quiz',
            type: 'quiz',
            durationMinutes: 15,
            summary: 'Assess core mole calculations, mechanics, and governance.',
            contentMarkdown: ['Answer each question carefully.'],
            quizQuestions: [
              {
                id: 'wc2q-1',
                prompt: 'Calculate the number of moles in 36 g of water (H₂O, molar mass = 18 g/mol).',
                options: ['0.5 mol', '1.0 mol', '2.0 mol', '4.0 mol'],
                correctIndex: 2,
                explanation: 'n = m / M = 36 / 18 = 2.0 moles.'
              },
              {
                id: 'wc2q-2',
                prompt: 'Which concept describes meeting present societal needs without compromising future generations?',
                options: ['Urbanization', 'Sustainable development', 'Inflation', 'Monoculture'],
                correctIndex: 1,
                explanation: 'Sustainable development balances economic progress with long-term environmental stewardship.'
              }
            ]
          }
        ]
      }
    ]
  },
  {
    id: 'wassce-science-electives',
    title: 'WASSCE Science Electives: Physics, Chemistry & Biology',
    subtitle: 'Dedicated SHS Science track covering Kinematics, Electromagnetism, Organic Chemistry, and Molecular Genetics.',
    subject: 'Physics, Chemistry & Biology',
    level: 'SHS / WASSCE',
    category: 'elective',
    shsProgramme: 'Science',
    instructorName: 'Dr. Akosua Boateng',
    instructorCredential: 'B.Sc. Biochemistry, PGDE · Senior WAEC Science Lead',
    durationWeeks: 14,
    coverKey: 'science',
    outcomes: [
      'Resolve projectile motion, circuits, and wave optics problems in Elective Physics',
      'Balance redox equations, titration calculations, and IUPAC organic nomenclature in Chemistry',
      'Explain DNA replication, enzyme kinetics, and ecological pyramids in Elective Biology'
    ],
    createdAt: '2026-02-02T09:00:00.000Z',
    modules: [
      {
        id: 'wsci-mod-1',
        title: 'Module 1: Mechanics, Titration & Cellular Genetics',
        description: 'High-yield elective preparation for SHS Science students.',
        lessons: [
          {
            id: 'wsci-les-1',
            title: '1.1 Equations of Motion, Volumetric Analysis & Enzymes',
            type: 'video_lesson',
            durationMinutes: 36,
            isFreePreview: true,
            summary: 'Master SUVAT kinematics, C₁V₁/n₁ = C₂V₂/n₂ titrations, and enzyme-substrate specificity.',
            keyFormulas: ['v² = u² + 2as', '(CₐVₐ) / (C_bV_b) = nₐ / n_b'],
            contentMarkdown: [
              'SHS Science students must bridge mathematical fluency with rigorous laboratory interpretation across Physics, Chemistry, and Biology.',
              'In volumetric analysis, always write the balanced neutralization equation first to identify the exact mole ratio nₐ : n_b before plugging values into the titration formula.'
            ]
          },
          {
            id: 'wsci-les-2',
            title: '1.2 SHS Science Electives Quiz',
            type: 'quiz',
            durationMinutes: 15,
            summary: 'Assess kinematics, chemistry molarity, and biological enzymes.',
            contentMarkdown: ['Select the correct option for each question.'],
            quizQuestions: [
              {
                id: 'wsq-1',
                prompt: 'A car starts from rest and accelerates uniformly at 3 m/s² for 4 s. Find its final velocity.',
                options: ['7 m/s', '12 m/s', '24 m/s', '48 m/s'],
                correctIndex: 1,
                explanation: 'v = u + at = 0 + 3(4) = 12 m/s.'
              },
              {
                id: 'wsq-2',
                prompt: 'Which functional group characterizes alkanoic (carboxylic) acids?',
                options: ['−OH', '−CHO', '−COOH', '−NH₂'],
                correctIndex: 2,
                explanation: 'Carboxylic acids contain the carboxyl functional group −COOH.'
              }
            ]
          }
        ]
      }
    ]
  },
  {
    id: 'wassce-business-electives',
    title: 'WASSCE Business Electives: Accounting, Management & Economics',
    subtitle: 'Comprehensive SHS Business track covering Financial Accounting, Business Management, Costing, and Economics.',
    subject: 'Financial Accounting, Business Mgmt & Economics',
    level: 'SHS / WASSCE',
    category: 'elective',
    shsProgramme: 'Business',
    instructorName: 'Emmanuel K. Mensah',
    instructorCredential: 'M.Ed. Mathematics & Business Quantitative Lead · WASSCE Examiner Prep',
    durationWeeks: 14,
    coverKey: 'campus',
    outcomes: [
      'Prepare Trading, Profit & Loss accounts and Statements of Financial Position with adjustments',
      'Analyze demand-supply elasticity, national income, and monetary policy in Economics',
      'Apply organizational leadership, marketing mix, and break-even costing in Business Management'
    ],
    createdAt: '2026-02-03T09:00:00.000Z',
    modules: [
      {
        id: 'wbus-mod-1',
        title: 'Module 1: Final Accounts, Costing & Market Equilibrium',
        description: 'Core quantitative and essay mastery for SHS Business scholars.',
        lessons: [
          {
            id: 'wbus-les-1',
            title: '1.1 Accounting Equation, Accruals & Price Elasticity',
            type: 'video_lesson',
            durationMinutes: 35,
            isFreePreview: true,
            summary: 'Balance Assets = Capital + Liabilities and compute Price Elasticity of Demand (PED).',
            keyFormulas: [
              'Assets = Equity (Capital) + Liabilities',
              'Gross Profit = Net Sales − Cost of Goods Sold',
              'PED = (% Change in Quantity Demanded) / (% Change in Price)'
            ],
            contentMarkdown: [
              'Every double-entry adjustment affects both the Income Statement and the Statement of Financial Position. Remember: accrued expenses are added to expenses and shown under current liabilities.',
              'In Business Economics, goods with |PED| > 1 are price elastic—meaning a modest price reduction increases total revenue.'
            ]
          },
          {
            id: 'wbus-les-2',
            title: '1.2 SHS Business Electives Quiz',
            type: 'quiz',
            durationMinutes: 15,
            summary: 'Test accounting adjustments, gross profit, and elasticity.',
            contentMarkdown: ['Answer all questions below.'],
            quizQuestions: [
              {
                id: 'wbq-1',
                prompt: 'If Net Sales = GHS 45,000 and Cost of Goods Sold = GHS 29,000, what is Gross Profit?',
                options: ['GHS 16,000', 'GHS 74,000', 'GHS 14,000', 'GHS 29,000'],
                correctIndex: 0,
                explanation: 'Gross Profit = Net Sales − Cost of Goods Sold = 45,000 − 29,000 = GHS 16,000.'
              },
              {
                id: 'wbq-2',
                prompt: 'Which management function involves setting goals and deciding actions ahead of time?',
                options: ['Controlling', 'Planning', 'Staffing', 'Delegation'],
                correctIndex: 1,
                explanation: 'Planning establishes objectives and determines the strategy to achieve them.'
              }
            ]
          }
        ]
      }
    ]
  },
  {
    id: 'wassce-general-arts-electives',
    title: 'WASSCE General Arts: Economics, Literature, Geography & Government',
    subtitle: 'Targeted SHS General Arts elective preparation spanning Economic Theory, Literary Analysis, Map Reading, and Politics.',
    subject: 'Economics, Literature, Geography & Government',
    level: 'SHS / WASSCE',
    category: 'elective',
    shsProgramme: 'General Arts',
    instructorName: 'Grace Osei-Tutu',
    instructorCredential: 'M.A. Applied Linguistics · General Arts & Humanities Chair',
    durationWeeks: 14,
    coverKey: 'english',
    outcomes: [
      'Evaluate literary devices, characterization, and unseen poetry in Literature-in-English',
      'Interpret topographic contour maps, drainage patterns, and climate graphs in Geography',
      'Construct analytical WASSCE essays in Economics, Government, History, and French'
    ],
    createdAt: '2026-02-04T09:00:00.000Z',
    modules: [
      {
        id: 'wgart-mod-1',
        title: 'Module 1: Literary Criticism, Constitutionalism & Cartography',
        description: 'Interdisciplinary distinction prep for General Arts students.',
        lessons: [
          {
            id: 'wgart-les-1',
            title: '1.1 Poetic Devices, Separation of Powers & Contour Maps',
            type: 'video_lesson',
            durationMinutes: 32,
            isFreePreview: true,
            summary: 'Analyze metaphor, irony, and tone alongside topographic relief and constitutional checks.',
            keyFormulas: [
              'Gradient = Vertical Interval (VI) / Horizontal Equivalent (HE)',
              'Close contour lines = Steep slope; Wide contour lines = Gentle slope'
            ],
            contentMarkdown: [
              'In WASSCE Literature-in-English, never merely name a figure of speech—explain how the metaphor or irony shapes the poem’s mood and theme.',
              'In Geography Paper 2 map work, convert both Vertical Interval and Horizontal Equivalent into identical units (metres) before expressing the gradient as 1 : N.'
            ]
          },
          {
            id: 'wgart-les-2',
            title: '1.2 SHS General Arts Electives Quiz',
            type: 'quiz',
            durationMinutes: 15,
            summary: 'Verify literary analysis, geography gradients, and government concepts.',
            contentMarkdown: ['Select the strongest option for each item.'],
            quizQuestions: [
              {
                id: 'wgaq-1',
                prompt: 'On a topographic map, tightly spaced contour lines indicate:',
                options: ['A gentle valley floor', 'A steep slope or escarpment', 'A flat plateau', 'Permanent swamp'],
                correctIndex: 1,
                explanation: 'Closely packed contours show elevation changing rapidly over a short horizontal distance—a steep slope.'
              },
              {
                id: 'wgaq-2',
                prompt: 'Which system concentrates sovereign constitutional power in a single central national legislature?',
                options: ['Federal system', 'Confederal system', 'Unitary system', 'Collegiate monarchy'],
                correctIndex: 2,
                explanation: 'A unitary state vests supreme legislative authority in the central government.'
              }
            ]
          }
        ]
      }
    ]
  }
];

export const SEED_LIVE_SESSIONS: LiveSession[] = [
  {
    id: 'live-bece-math-clinic',
    title: 'BECE Mathematics Intensive: Venn Diagrams & Plane Geometry',
    subject: 'Mathematics',
    level: 'JHS / BECE',
    instructorName: 'Emmanuel K. Mensah',
    scheduledDate: 'Today',
    scheduledTime: '16:30 GMT',
    durationMinutes: 60,
    status: 'live',
    description: 'Live interactive whiteboard problem-solving session walking through Section B past questions step by step.',
    agenda: [
      'Two-set & three-set Venn diagram word problems',
      'Polygon exterior & interior angle shortcuts',
      'Live student Q&A on the interactive board'
    ]
  },
  {
    id: 'live-science-cells',
    title: 'Integrated Science Lab: Photosynthesis, Osmosis & Acid-Base Titrations',
    subject: 'Integrated Science',
    level: 'JHS / BECE',
    instructorName: 'Dr. Akosua Boateng',
    scheduledDate: 'Tomorrow',
    scheduledTime: '17:00 GMT',
    durationMinutes: 55,
    status: 'scheduled',
    description: 'Guided virtual experiment breakdown with diagram labeling and BECE practical specimen tips.',
    agenda: [
      'Testing a leaf for starch — safety & procedure',
      'Comparing xylem & phloem vascular transport',
      'Neutralization equations & litmus indicators'
    ]
  },
  {
    id: 'live-wassce-calculus',
    title: 'WASSCE Elective Math: Optimization & Curve Sketching',
    subject: 'Elective Mathematics',
    level: 'SHS / WASSCE',
    instructorName: 'Emmanuel K. Mensah',
    scheduledDate: 'Friday',
    scheduledTime: '18:00 GMT',
    durationMinutes: 65,
    status: 'scheduled',
    description: 'Turning points, tangents, normals, and maximum-area word problems solved live on canvas.',
    agenda: [
      'First & second derivative tests',
      'Equations of tangents and normals',
      'Past WASSCE Paper 2 worked solution'
    ]
  },
  {
    id: 'replay-english-formal',
    title: 'English Composition Workshop: Formal Letters & Concord Mastery',
    subject: 'English Language',
    level: 'JHS / BECE',
    instructorName: 'Grace Osei-Tutu',
    scheduledDate: 'Recorded Replay',
    scheduledTime: '52 mins',
    durationMinutes: 52,
    status: 'recorded',
    description: 'Full recorded masterclass covering formal letter layout, tone, and common concord pitfalls.',
    agenda: [
      'Heading, salutation, and paragraph transitions',
      'Eliminating subject-verb agreement mistakes',
      'Examiner rubric checklist for 30/30 essays'
    ],
    replaySummary:
      'Key takeaway: Keep formal letters focused on 3 concise body paragraphs, avoid contractions like "don’t" or "can’t", and double-check that singular subjects paired with "together with" still take singular verbs.'
  }
];

export const SEED_LIVE_MESSAGES: LiveChatMessage[] = [
  {
    id: 'msg-1',
    sessionId: 'live-bece-math-clinic',
    userId: 'tutor-seed',
    userName: 'Emmanuel K. Mensah',
    userRole: 'instructor',
    kind: 'message',
    text: 'Welcome to today’s BECE Mathematics Intensive. Use the whiteboard canvas to follow along or raise your hand in chat with any question.',
    createdAt: '2026-11-30T09:50:00.000Z'
  },
  {
    id: 'msg-2',
    sessionId: 'live-bece-math-clinic',
    userId: 'student-seed',
    userName: 'Abena Mensah',
    userRole: 'student',
    kind: 'question',
    text: 'Sir, when a question says "at least one subject", does that include students offering both?',
    createdAt: '2026-11-30T09:54:00.000Z'
  },
  {
    id: 'msg-3',
    sessionId: 'live-bece-math-clinic',
    userId: 'tutor-seed',
    userName: 'Emmanuel K. Mensah',
    userRole: 'instructor',
    kind: 'message',
    text: 'Yes! "At least one" means the union n(A ∪ B), which includes Only A, Both, and Only B — everything inside the two circles.',
    createdAt: '2026-11-30T09:55:00.000Z'
  }
];

export const SEED_EXAM_DATES: ExamDate[] = [
  {
    id: 'exam-bece-2027',
    title: '2027 BECE National Examination',
    track: 'JHS / BECE',
    examDate: '2027-06-09T09:00:00.000Z',
    notes: 'Core Mathematics, English Language & Integrated Science sitting window.',
    createdAt: '2026-11-30T08:00:00.000Z',
    updatedAt: '2026-11-30T08:00:00.000Z'
  },
  {
    id: 'exam-wassce-2027',
    title: '2027 WASSCE School & Private Candidates',
    track: 'SHS / WASSCE',
    examDate: '2027-05-12T08:30:00.000Z',
    notes: 'Elective Mathematics & Core Subject written papers commence.',
    createdAt: '2026-11-30T08:00:00.000Z',
    updatedAt: '2026-11-30T08:00:00.000Z'
  },
  {
    id: 'exam-primary-diagnostic-2027',
    title: 'Upper Primary Term 2 Diagnostic Assessment',
    track: 'Upper Primary',
    examDate: '2027-03-20T09:00:00.000Z',
    notes: 'B.H.G Quantitative, Verbal & Computing checkpoint assessment.',
    createdAt: '2026-11-30T08:00:00.000Z',
    updatedAt: '2026-11-30T08:00:00.000Z'
  }
];

export const SEED_ROUTINE_SLOTS: RoutineSlot[] = [
  // Upper Primary Routine (LMS + Live)
  {
    id: 'rtn-up-mon',
    day: 'Monday',
    timeSlot: '15:30 – 16:30 GMT',
    track: 'Upper Primary',
    subject: 'Mathematics',
    activityType: 'LMS Lesson & Slides',
    title: 'Fractions, Decimals & Word Problems (LMS Interactive Slides)',
    lmsPath: '/courses',
    instructorName: 'Emmanuel K. Mensah',
  },
  {
    id: 'rtn-up-tue',
    day: 'Tuesday',
    timeSlot: '16:00 – 17:00 GMT',
    track: 'Upper Primary',
    subject: 'English Language',
    activityType: 'Live Whiteboard Class',
    title: 'Reading Comprehension & Sentence Structure Live Clinic',
    lmsPath: '/classroom',
    instructorName: 'Grace Osei-Tutu',
  },
  {
    id: 'rtn-up-wed',
    day: 'Wednesday',
    timeSlot: '15:30 – 16:30 GMT',
    track: 'Upper Primary',
    subject: 'Integrated Science',
    activityType: 'LMS Graded Quiz',
    title: 'Matter, Energy & Living Things Checkpoint Quiz in LMS',
    lmsPath: '/courses',
    instructorName: 'Dr. Akosua Boateng',
  },
  {
    id: 'rtn-up-thu',
    day: 'Thursday',
    timeSlot: '16:00 – 17:00 GMT',
    track: 'Upper Primary',
    subject: 'Computing & ICT',
    activityType: 'LMS Lesson & Slides',
    title: 'Digital Literacy & Safe Computing Practice Module',
    lmsPath: '/courses',
    instructorName: 'Kwame Boateng',
  },
  {
    id: 'rtn-up-fri',
    day: 'Friday',
    timeSlot: '15:30 – 16:30 GMT',
    track: 'Upper Primary',
    subject: 'Core Foundations',
    activityType: 'LMS Assignment',
    title: 'Weekly Written Problem Set Submission & Tutor Marking',
    lmsPath: '/portal',
    instructorName: 'B.H.G Primary Faculty',
  },
  {
    id: 'rtn-up-sat',
    day: 'Saturday',
    timeSlot: '09:30 – 11:00 GMT',
    track: 'Upper Primary',
    subject: 'All Track Subjects',
    activityType: 'LMS Past Paper Clinic',
    title: 'Weekend LMS Revision Notes & Diagnostic Review',
    lmsPath: '/portal',
    instructorName: 'B.H.G Primary Faculty',
  },

  // JHS / BECE Routine (LMS + Live)
  {
    id: 'rtn-jhs-mon',
    day: 'Monday',
    timeSlot: '16:30 – 17:45 GMT',
    track: 'JHS / BECE',
    subject: 'Core Mathematics',
    activityType: 'LMS Lesson & Slides',
    title: 'Algebraic Expressions, Sets & Linear Equations (LMS Deck)',
    lmsPath: '/courses',
    instructorName: 'Emmanuel K. Mensah',
  },
  {
    id: 'rtn-jhs-tue',
    day: 'Tuesday',
    timeSlot: '16:30 – 17:45 GMT',
    track: 'JHS / BECE',
    subject: 'Integrated Science',
    activityType: 'Live Whiteboard Class',
    title: 'BECE Science Diagrams, Acid-Base Reactions & Live Q&A',
    lmsPath: '/classroom',
    instructorName: 'Dr. Akosua Boateng',
  },
  {
    id: 'rtn-jhs-wed',
    day: 'Wednesday',
    timeSlot: '17:00 – 18:00 GMT',
    track: 'JHS / BECE',
    subject: 'English Language',
    activityType: 'LMS Graded Quiz',
    title: 'Concord, Lexis & Structure Timed LMS Objective Quiz',
    lmsPath: '/courses',
    instructorName: 'Grace Osei-Tutu',
  },
  {
    id: 'rtn-jhs-thu',
    day: 'Thursday',
    timeSlot: '16:30 – 17:45 GMT',
    track: 'JHS / BECE',
    subject: 'Social Studies & Electives',
    activityType: 'LMS Lesson & Slides',
    title: 'Civic Responsibility, Computing & Career Tech LMS Modules',
    lmsPath: '/courses',
    instructorName: 'B.H.G JHS Faculty',
  },
  {
    id: 'rtn-jhs-fri',
    day: 'Friday',
    timeSlot: '17:00 – 18:15 GMT',
    track: 'JHS / BECE',
    subject: 'Mathematics & Science',
    activityType: 'LMS Assignment',
    title: 'BECE Section B Essay & Calculation Submission in LMS',
    lmsPath: '/portal',
    instructorName: 'Emmanuel K. Mensah',
  },
  {
    id: 'rtn-jhs-sat',
    day: 'Saturday',
    timeSlot: '10:00 – 12:00 GMT',
    track: 'JHS / BECE',
    subject: 'BECE Past Questions',
    activityType: 'LMS Past Paper Clinic',
    title: 'Live Whiteboard Past Paper Walkthrough & LMS Replay Archive',
    lmsPath: '/classroom',
    instructorName: 'B.H.G BECE Examiners',
  },

  // SHS / WASSCE Routine (LMS + Live)
  {
    id: 'rtn-shs-mon',
    day: 'Monday',
    timeSlot: '18:00 – 19:15 GMT',
    track: 'SHS / WASSCE',
    subject: 'Core & Elective Mathematics',
    activityType: 'LMS Lesson & Slides',
    title: 'Functions, Trigonometry & Calculus Interactive LMS Slides',
    lmsPath: '/courses',
    instructorName: 'Emmanuel K. Mensah',
  },
  {
    id: 'rtn-shs-tue',
    day: 'Tuesday',
    timeSlot: '18:00 – 19:15 GMT',
    track: 'SHS / WASSCE',
    subject: 'Science / Business / Arts Electives',
    activityType: 'LMS Graded Quiz',
    title: 'Track Elective Timed Multiple-Choice Mastery Test in LMS',
    lmsPath: '/courses',
    instructorName: 'B.H.G SHS Faculty',
  },
  {
    id: 'rtn-shs-wed',
    day: 'Wednesday',
    timeSlot: '18:00 – 19:15 GMT',
    track: 'SHS / WASSCE',
    subject: 'English Language & Social Studies',
    activityType: 'Live Whiteboard Class',
    title: 'WASSCE Summary Writing, Essay Structure & Oral English Live',
    lmsPath: '/classroom',
    instructorName: 'Grace Osei-Tutu',
  },
  {
    id: 'rtn-shs-thu',
    day: 'Thursday',
    timeSlot: '18:00 – 19:15 GMT',
    track: 'SHS / WASSCE',
    subject: 'General Science & Programme Electives',
    activityType: 'LMS Lesson & Slides',
    title: 'Physics, Chemistry, Accounting & Government LMS Study Units',
    lmsPath: '/courses',
    instructorName: 'B.H.G SHS Faculty',
  },
  {
    id: 'rtn-shs-fri',
    day: 'Friday',
    timeSlot: '18:00 – 19:30 GMT',
    track: 'SHS / WASSCE',
    subject: 'WASSCE Paper 2',
    activityType: 'LMS Assignment',
    title: 'Structured Theory & Practical Assignment Marking in LMS',
    lmsPath: '/portal',
    instructorName: 'B.H.G WASSCE Tutors',
  },
  {
    id: 'rtn-shs-sat',
    day: 'Saturday',
    timeSlot: '13:00 – 15:00 GMT',
    track: 'SHS / WASSCE',
    subject: 'WASSCE Examination Clinic',
    activityType: 'LMS Past Paper Clinic',
    title: 'Chief Examiner Past Paper Clinic + Recorded LMS Replay',
    lmsPath: '/classroom',
    instructorName: 'B.H.G WASSCE Faculty',
  },
];

