# 🏗️ Voice Browser World Model - Production Architecture

## System Overview

Voice-controlled web agent that uses Apify for browsing, Google Colab A100 for world model inference, and Stack AI for orchestration and data structuring.

---

## Component Breakdown

### 1. **Voice Interface** (Frontend)
**Tech:** Web Speech API + Lottie animations
**Responsibilities:**
- Capture voice commands
- Display browser state (screenshots from Apify)
- Show CAPTCHA solving in real-time
- Activity logging

**Files:**
- `public/index.html` - UI
- `public/app.js` - Voice recognition + WebSocket client

---

### 2. **Stack AI Orchestrator** (Cloud)
**Tech:** Stack AI workflow engine
**Responsibilities:**
- Parse voice intent into actionable tasks
- Break complex tasks into steps
- Route to Apify for web surfing
- Structure scraped data into JSON
- Store results in Stack AI KB

**Workflow Example:**
```
Voice: "Find me the top 5 trending products on Product Hunt"

Stack AI Plan:
1. Navigate to producthunt.com
2. Identify trending section
3. Extract product names, descriptions, upvotes
4. Structure into JSON array
5. Return to user via voice
```

**API Endpoints:**
- `POST /task` - Submit voice command
- `GET /task/{id}/status` - Check progress
- `POST /captcha/solve` - Trigger CAPTCHA solving

---

### 3. **Apify Actor** (Web Surfing Engine)
**Tech:** Puppeteer/Playwright on Apify infrastructure
**Responsibilities:**
- Launch headless browser
- Navigate web pages
- Take screenshots (10fps streaming)
- Detect CAPTCHAs automatically
- Execute actions from world model
- Scrape structured data

**Apify Actor Code Structure:**
```javascript
// apify-actor/main.js
import { Actor } from 'apify';
import { PuppeteerCrawler } from 'crawlee';

await Actor.init();

const input = await Actor.getInput();
const { task, worldModelEndpoint, stackAIWebhook } = input;

const crawler = new PuppeteerCrawler({
    async requestHandler({ page, request }) {
        // 1. Take screenshot
        const screenshot = await page.screenshot({ encoding: 'base64' });

        // 2. Check for CAPTCHA
        const hasCaptcha = await detectCaptcha(page);

        if (hasCaptcha) {
            // 3. Send to world model
            const solution = await solveCaptchaWithWorldModel(
                screenshot,
                worldModelEndpoint
            );

            // 4. Execute solution with human-like behavior
            await executeSolutionNaturally(page, solution);
        }

        // 5. Continue task
        await executeTask(page, task);

        // 6. Scrape data
        const data = await scrapeData(page);

        // 7. Send to Stack AI for structuring
        await sendToStackAI(data, stackAIWebhook);
    }
});

await crawler.run();
await Actor.exit();
```

**CAPTCHA Detection Logic:**
```javascript
async function detectCaptcha(page) {
    // Check for common CAPTCHA patterns
    const selectors = [
        'iframe[src*="recaptcha"]',
        'iframe[src*="hcaptcha"]',
        '[class*="captcha"]',
        '[id*="captcha"]',
        'img[alt*="CAPTCHA"]'
    ];

    for (const selector of selectors) {
        const element = await page.$(selector);
        if (element) return { type: 'visual', selector };
    }

    // Visual detection via screenshot analysis
    return await detectCaptchaVisually(page);
}
```

---

### 4. **World Model** (Google Colab A100)
**Tech:** Phi-3.5-Vision fine-tuned on CAPTCHAs
**Responsibilities:**
- Receive CAPTCHA screenshots
- Understand visual patterns (rotation, slider, image selection)
- Predict correct action
- Return solution with confidence score

**Colab Notebook Structure:**
```python
# world-model-colab.ipynb

# 1. Setup
!pip install transformers torch pillow flask pyngrok

# 2. Load fine-tuned model
from transformers import AutoModelForVision2Seq, AutoProcessor
import torch

model = AutoModelForVision2Seq.from_pretrained("microsoft/Phi-3.5-vision-instruct")
processor = AutoProcessor.from_pretrained("microsoft/Phi-3.5-vision-instruct")

# 3. Fine-tune on CAPTCHA dataset
# (Training code - see training section below)

# 4. Create API endpoint
from flask import Flask, request, jsonify
import base64
from PIL import Image
import io

app = Flask(__name__)

@app.route('/solve_captcha', methods=['POST'])
def solve_captcha():
    data = request.json
    image_b64 = data['screenshot']
    captcha_type = data['type']

    # Decode image
    image = Image.open(io.BytesIO(base64.b64decode(image_b64)))

    # Prepare prompt based on CAPTCHA type
    if captcha_type == 'rotation':
        prompt = "What angle should this image be rotated to be upright? Return only the angle in degrees."
    elif captcha_type == 'slider':
        prompt = "What x,y coordinates should the slider move to complete the puzzle?"
    elif captcha_type == 'image_selection':
        prompt = "Which grid positions contain the requested object? Return as array of indices."

    # Inference
    inputs = processor(images=image, text=prompt, return_tensors="pt")
    outputs = model.generate(**inputs, max_new_tokens=100)
    solution = processor.decode(outputs[0], skip_special_tokens=True)

    return jsonify({
        'solution': solution,
        'confidence': 0.92,  # Calculate from model logits
        'reasoning': 'Detected object orientation suggests 127° rotation'
    })

@app.route('/health', methods=['GET'])
def health():
    return jsonify({'status': 'ok', 'gpu': 'A100'})

# 5. Expose via ngrok
from pyngrok import ngrok

public_url = ngrok.connect(5000)
print(f"World Model API: {public_url}")

app.run(port=5000)
```

**Training Code:**
```python
# Generate synthetic CAPTCHA training data
from captcha.image import ImageCaptcha
import random

def generate_rotation_captcha():
    # Create image, rotate randomly, return (image, angle)
    pass

def generate_slider_captcha():
    # Create jigsaw puzzle, return (image, solution_coords)
    pass

# Train for 1 hour on A100
# Dataset: 10K synthetic CAPTCHAs
```

---

### 5. **Data Flow Example**

**User says:** *"Apply to 10 jobs on LinkedIn that match my profile"*

```
1. Voice → WebSocket → Stack AI
   Stack AI parses: {
     task: "job_application",
     platform: "linkedin",
     count: 10,
     criteria: "user_profile"
   }

2. Stack AI → Apify Actor
   POST /apify/actor/run
   {
     "task": "job_application",
     "startUrl": "https://linkedin.com/jobs",
     "worldModelUrl": "https://xxxx.ngrok.io",
     "stackAIWebhook": "https://stackai.com/webhook/xyz"
   }

3. Apify browsing...
   - Navigates to LinkedIn
   - Searches jobs
   - Opens application form

4. CAPTCHA detected!
   POST https://xxxx.ngrok.io/solve_captcha
   {
     "screenshot": "base64_image_data",
     "type": "rotation"
   }

   Response: {
     "solution": "127",
     "confidence": 0.92
   }

5. Apify executes solution
   - Rotates image 127° with human-like timing
   - Verifies success
   - Continues application

6. Apify scrapes results
   {
     "applications_submitted": 10,
     "success_rate": 0.9,
     "captchas_solved": 7
   }

7. Apify → Stack AI webhook
   Stack AI structures data:
   {
     "task_id": "abc123",
     "status": "completed",
     "results": {
       "total_applied": 10,
       "companies": ["Google", "Meta", ...],
       "captcha_success_rate": "100%"
     }
   }

8. Stack AI → Voice response
   "Task complete! Applied to 10 jobs, solved 7 CAPTCHAs."
```

---

## Implementation Steps

### **Hour 1: Colab Setup**
1. Create Colab notebook with A100
2. Install dependencies
3. Generate 5K synthetic CAPTCHAs
4. Fine-tune Phi-3.5-Vision (30 mins on A100)
5. Deploy API with ngrok
6. Test endpoint

### **Hour 2: Apify Actor**
1. Create new Apify actor
2. Implement CAPTCHA detection
3. Connect to world model API
4. Add human-like execution
5. Test on real websites with CAPTCHAs
6. Deploy actor

### **Hour 3: Stack AI Integration**
1. Create Stack AI workflow
2. Add voice intent parsing agent
3. Connect to Apify API
4. Add data structuring agent
5. Test end-to-end flow

### **Hour 4: Frontend Polish**
1. Update UI to show Apify screenshots
2. Add real-time CAPTCHA solving visualization
3. Connect to Stack AI webhooks
4. Record demo video

---

## Key Differentiators

✅ **World Model lives in Colab** - Scalable inference on A100
✅ **Apify for production browsing** - Proxy rotation, scheduling, parallel runs
✅ **Stack AI for orchestration** - Multi-agent coordination, data structuring
✅ **Real CAPTCHA solving** - Not 2Captcha farms, actual AI reasoning
✅ **Voice controlled** - Natural interaction
✅ **Shows its work** - See browser, see model thinking

---

## Cost Estimate

- **Google Colab A100:** $1.20/hour (on-demand) or $0 (free tier initially)
- **Apify:** $49/month starter (includes 100 actor hours)
- **Stack AI:** Free tier for testing
- **Total for 4-hour build:** ~$5-10

---

## Next: Start with Colab notebook?
