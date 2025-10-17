# Stack AI Workflow Configuration

## Workflow: Voice Browser Orchestrator

### Overview
Multi-agent system that orchestrates voice commands → Apify web surfing → world model CAPTCHA solving → structured data output

---

## Agents

### 1. **Intent Parser Agent**
**Type:** LLM Agent (GPT-4)

**System Prompt:**
```
You are an intent parser for a voice-controlled web browser.
Convert natural language commands into structured tasks.

Input: User's voice command
Output: JSON with task structure

Examples:
- "Find me jobs on LinkedIn" → {"task": "job_search", "platform": "linkedin", "action": "scrape"}
- "Fill out the contact form on example.com" → {"task": "form_fill", "url": "example.com", "action": "fill"}
- "Search Google for best laptops and compare prices" → {"task": "search_compare", "query": "best laptops", "action": "scrape_compare"}

Always include:
- task: (job_search, form_fill, search, navigate, etc.)
- action: (scrape, fill, click, navigate)
- url or platform: where to start
- Any specific parameters from the command
```

**Input Variables:**
- `voice_command`: String from voice recognition

**Output:**
- `parsed_intent`: JSON object

---

### 2. **Task Planner Agent**
**Type:** LLM Agent (GPT-4)

**System Prompt:**
```
You are a task planning agent. Break down complex web automation tasks into steps.

Input: Parsed intent JSON
Output: Step-by-step execution plan

Example:
Input: {"task": "job_search", "platform": "linkedin", "action": "scrape"}

Output:
{
  "steps": [
    {"action": "navigate", "url": "https://linkedin.com/jobs", "order": 1},
    {"action": "detect_captcha", "order": 2},
    {"action": "search", "query": "from_user_profile", "order": 3},
    {"action": "scrape", "selector": ".job-card", "count": 10, "order": 4},
    {"action": "structure_data", "format": "json", "order": 5}
  ],
  "world_model_needed": true,
  "estimated_time": "2-3 minutes"
}
```

**Input Variables:**
- `parsed_intent`: From Intent Parser

**Output:**
- `execution_plan`: JSON with steps

---

### 3. **Apify Executor Agent**
**Type:** HTTP Request Agent

**Configuration:**
```json
{
  "method": "POST",
  "url": "https://api.apify.com/v2/acts/YOUR_ACTOR_ID/runs",
  "headers": {
    "Authorization": "Bearer ${APIFY_API_TOKEN}",
    "Content-Type": "application/json"
  },
  "body": {
    "task": "${execution_plan.steps}",
    "startUrl": "${execution_plan.startUrl}",
    "worldModelUrl": "${WORLD_MODEL_URL}",
    "stackAIWebhook": "${STACK_AI_WEBHOOK_URL}"
  }
}
```

**Output:**
- `apify_run_id`: Actor run ID
- `status_url`: URL to check run status

---

### 4. **Data Structurer Agent**
**Type:** LLM Agent (GPT-4)

**System Prompt:**
```
You are a data structuring agent.
Convert raw scraped HTML/text into clean, structured JSON.

Input: Raw data from Apify scraping
Output: Clean, structured JSON

Example:
Input:
```
Senior Developer at Google
$150k-$200k
5+ years experience required
```

Output:
```json
{
  "position": "Senior Developer",
  "company": "Google",
  "salary": {
    "min": 150000,
    "max": 200000,
    "currency": "USD"
  },
  "experience_required": "5+ years",
  "extracted_at": "2025-10-17T10:30:00Z"
}
```

Always extract:
- Key entities (company, product, price, etc.)
- Structured format (arrays for lists, objects for entities)
- Metadata (timestamp, source URL)
- Clean text (remove HTML, normalize whitespace)
```

**Input Variables:**
- `raw_data`: From Apify scraping

**Output:**
- `structured_data`: Clean JSON

---

### 5. **Response Generator Agent**
**Type:** LLM Agent (GPT-4) + ElevenLabs TTS

**System Prompt:**
```
You are a voice assistant. Generate natural, concise responses about completed tasks.

Input: Task results and structured data
Output: Conversational summary for text-to-speech

Guidelines:
- Be concise (2-3 sentences)
- Highlight key results
- Mention any issues (CAPTCHAs solved, errors, etc.)
- Use natural language

Example:
Input: {"task": "job_search", "results": {"jobs_found": 10, "captchas_solved": 2}}

Output: "I found 10 job openings that match your profile. Solved 2 CAPTCHAs along the way. All results are saved and ready for you to review."
```

**Input Variables:**
- `structured_data`: From Data Structurer
- `apify_stats`: Run statistics

**Output:**
- `voice_response`: Text for TTS

---

## Workflow Connections

```
Voice Command (User)
    ↓
[1. Intent Parser Agent]
    ↓
[2. Task Planner Agent]
    ↓
[3. Apify Executor Agent] ←→ [World Model API (Colab)]
    ↓                            ↓ (CAPTCHA solving)
    ↓                            ↓
[Webhook receives data from Apify]
    ↓
[4. Data Structurer Agent]
    ↓
[5. Response Generator Agent]
    ↓
[Store in Stack AI Knowledge Base]
    ↓
Voice Response (ElevenLabs TTS)
```

---

## Webhook Handlers

### `/webhook/apify_event`
Receives events from Apify actor:

```javascript
// Event types
- captcha_detected: { url, type }
- captcha_solved: { url, type, confidence }
- data_extracted: { url, data }
- task_complete: { stats }
```

Action:
- Log events
- Update task status
- Trigger Data Structurer when data received
- Notify user via voice when complete

---

## Environment Variables

```
APIFY_API_TOKEN=your_apify_token
WORLD_MODEL_URL=https://xxxx.ngrok-free.app
STACK_AI_WEBHOOK_URL=https://api.stack-ai.com/webhook/YOUR_ID
ELEVENLABS_API_KEY=your_elevenlabs_key
```

---

## Knowledge Base

Store all extracted data in Stack AI KB:

**Collections:**
- `web_scraping_results` - All scraped data
- `captcha_solving_logs` - CAPTCHA performance metrics
- `task_history` - User task history

**Indexing:**
- By task type
- By timestamp
- By source URL
- By user

---

## Example Flow

**User says:** "Apply to 5 developer jobs on LinkedIn"

1. **Intent Parser** outputs:
```json
{
  "task": "job_application",
  "platform": "linkedin",
  "position": "developer",
  "count": 5
}
```

2. **Task Planner** outputs:
```json
{
  "steps": [
    {"action": "navigate", "url": "https://linkedin.com/jobs"},
    {"action": "search", "query": "developer jobs"},
    {"action": "apply", "count": 5},
    {"action": "handle_captcha", "method": "world_model"}
  ]
}
```

3. **Apify Executor** starts actor run
   - Navigates to LinkedIn
   - Encounters CAPTCHA
   - Sends screenshot to World Model
   - World Model returns solution
   - Executes solution with human-like behavior
   - Continues applying to jobs
   - Extracts application confirmations

4. **Webhook** receives events:
   - `captcha_solved` (3 times)
   - `data_extracted` (5 application confirmations)
   - `task_complete` (stats)

5. **Data Structurer** formats:
```json
{
  "applications": [
    {"company": "Google", "position": "Senior Dev", "status": "submitted"},
    {"company": "Meta", "position": "Full Stack", "status": "submitted"},
    ...
  ],
  "total": 5,
  "success_rate": 1.0,
  "captchas_solved": 3
}
```

6. **Response Generator** creates:
```
"Done! I applied to 5 developer positions: Google, Meta, Amazon, Microsoft, and Apple.
Solved 3 CAPTCHAs along the way. All applications submitted successfully."
```

7. **ElevenLabs TTS** speaks the response

---

## Stack AI Setup Steps

1. Create new workflow "Voice Browser Orchestrator"
2. Add 5 agents as described above
3. Connect agents in sequence
4. Add webhook endpoint
5. Configure environment variables
6. Test with sample voice command
7. Deploy workflow

---

## API Endpoints (Stack AI)

```
POST /api/voice_command
Body: { "command": "user's voice input" }
Response: { "task_id": "xxx", "status": "processing" }

GET /api/task_status/{task_id}
Response: { "status": "complete", "data": {...} }

POST /webhook/apify_event (internal)
Body: { "event": "...", "data": {...} }
```

---

## Monitoring & Logging

Track:
- Command success rate
- CAPTCHA solve rate
- Average task completion time
- Most common tasks
- Error rates by domain

Store in Stack AI analytics dashboard.
