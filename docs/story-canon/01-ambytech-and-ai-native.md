# Era 1 · AmbyTech & AI Native Since Day 1

- **Home LEGO Era ID:** `ambytech` (Level 4, top of sculpture)
- **Timeline Span:** AmbyTech `Jul 2024 – Present` · AI Native Continuous Thread `Nov 2022 – Present`
- **Hard Redline:** **NEVER name specific customer companies** in public copy or maps.

---

## 1. AmbyTech — Sole AI PM & Zero-to-One Platform Builder
> **Narrative Weight:** This era must NOT be reduced to "POV glasses + 6 pilots." The remote support hardware kit is roughly the 8th–10th most important story here—unique enough for a beat/visual, but AmbyTech needs **multiple sub-beats** showing platform architecture, engineering leadership, and product judgment under high ambiguity.

### Core Sub-Beats
1. **Sole AI PM Ownership & 6-Month Engineering Leadership**
   - Joined as one of the first three hires and fought to own the entire AI product roadmap end-to-end under extreme ambiguity, growing sharper in decision-making and ownership with trust from the CEO.
   - Drove the strategic pivot from low AI usage in the product to an AI-first agentic platform.
   - Collaborated deeply on agentic workflow infrastructure and architecture with AI engineers (high engineering overlap), writing technical specs alongside product specs and mockups.
   - Stepped in to lead not only AI engineers, but also frontend and backend engineers for ~6 months when the company had no engineering lead.

2. **Upfront Context Enrichment Layer & Unstructured Data Pipeline**
   - Industrial customers run complex, aging machinery whose documentation consists of **1,000+ page unstructured PDFs** (often physical scans of paper manuals containing circuit diagrams and industrial iconography) plus tribal knowledge captured in customer videos.
   - Even frontier parsers (LlamaParse, Reducto) missed ~50% of critical information on these documents.
   - Designed an upfront ingestion and enrichment pipeline that builds a durable **context layer** adaptable to new models over time—plus customer-curated tribal-knowledge video pipelines that users can continually maintain and edit.
   - **Dynamic RAG Chunking Judgment:** Early engineering defaulted to uniform single-size RAG chunks (standard internet advice). Relying on intuition for the structure of industrial manuals, Arjun pushed to deviate and build dynamic, variable-sized chunks—6 months before the broader industry converged on dynamic chunking.
   - **Pragmatic Stack Bets:** Chose **LangChain** (open-source orchestration + agent eval roadmap) and self-hosted **Temporal** (scalable orchestration for massive upfront bulk PDF pipelines, tens of thousands of pages per machine).

3. **Tenant-Configurable Platform ("Grow With the Models, Zero Code Deploys")**
   - Core product philosophy: *"We don't sell perfect. We sell a system that grows with the customer and upgrades automatically as frontier models improve—without requiring a new code deployment."*
   - Deliberate UX boundary: **Do NOT force customers to build their own agents.** Customers state the problems they need solved; trained product/sales reps configure tenant-level config sets (role-specific, profile-specific, industry-specific instructions and UI themes) without custom code.
   - Ships with 4 default knowledge structures—**Preventative Maintenance**, **SOPs**, **FAQs**, and **Error Codes**—spanning basic operational help → daily maintenance → service maintenance → complex troubleshooting/break-fix, plus custom modules.
   - Enabled rapid cross-industry expansion beyond primary aerospace manufacturing into medical devices and pharmaceutical R&D equipment.
   - **Three-Part Platform Architecture:**
     1. **Technician / Operator Mobile & Web App** (built in Flutter)
     2. **Desktop Browser Workbench** (for admins, managers, experts to curate content, schedule tasks, assign tickets)
     3. **Cloud Backend & AI Services Layer** (dual scalability: live customer traffic + high-volume bulk data-ingestion uploads)
   - Also pioneering an agentic software factory (Oct 2026+).

4. **Custom Hands-Free Remote Support Kit & Live Field Pilots**
   - Off-the-shelf all-in-one AR glasses failed factory floors on heat, battery, noise, safety, and ergonomics.
   - Iterated off-the-shelf components into an OSHA/ANSI-compliant **two-unit assembly**:
     1. **Separate bone-conduction Bluetooth headset with a boom microphone** (paired with foam earplugs for loud factory floors).
     2. **Separate safety glasses with a wired POV camera embedded inside a 3D-printed clip snapped onto the top brow bar** (NOT embedded inside the glasses frame, and NOT a single merged unit).
   - Validated across 6 live pilots (US aerospace manufacturing & India pharma/medtech — **do not name customers**), slashing a 2-week machine outage down to 6 hours live.

### Visual Direction (Track 2 Reference)
- **Tier:** T1 (multi-beat / multi-modality).
- **Keep:** Clean lo-fi line-drawn clarity (`R1 P3` spirit) + camera slotting assembly concept (`R2 A1`), accurately depicting the **2 separate units** (boom-mic bone-conduction headset + safety glasses with top-mounted 3D-printed wired camera clip).
- **Kill:** Overly detailed/noisy 3D glasses, merged single-unit inaccuracies, naming any customer on the pilot map, oversized map, throwaway click-to-reduce outage bar, or cramming all of AmbyTech into 3 sub-tabs.

---

## 2. AI Native Since Day 1 (`Nov 2022 – Present`)
> **Narrative Weight:** Major defining differentiator—growing *with* the technology from the day ChatGPT launched, bridging frontier theory and reliable physical-world adoption.

### Core Story Beats
- **YouTube & Podcast Intelligence Edge:** Already an obsessive audio-visual learner before AI; once the AI wave hit, a week-to-week diet of engineers, builders, designers, PMs, and VCs gave a massive real-time edge inside school and organizations.
- **Learning Aid, Not Answer Engine:** Used AI during MBA/projects as a leverage multiplier to expand breadth and accelerate depth in new domains—not as a shortcut.
- **Frontier vs. Real-World Reliability ("Not Everyone Wants a Chatbot"):** On real factory floors where safety is critical and connectivity/form factors are harsh, bad software wastes real time and creates bad data.
- **The Data Flywheel Insight:** Good software that stays out of the way when unneeded and works reliably when needed produces richer human input → which compounds AI/agent usefulness as models improve.
- **Knowing When to Trust vs. Distrust AI:** Translating hype into dependable product capabilities (e.g., dynamic RAG, evals, source traceability, human-in-the-loop editing).

### Visual Direction (Track 2 Reference)
- **Tier:** T2 (`2D Auto-Play`, Blend).
- **Keep:** Theme of **hype vs. shipped capability** over time showing how evolving AI model waves drove real product architecture decisions and throughput.
- **Kill:** Odometer dial analogy (`R2 A1`), generic meaningless waveform (`R1 P3` Signal Scope).
