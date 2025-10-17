# 🎤 Voice Commands Guide

## **YES! You can use Apify to browse the internet and extract data!**

---

## 🌐 What You Can Do:

### **1. Reddit - Get Trending Topics**
**Say:** "Go to reddit.com and tell me what's trending"

**What happens:**
- Apify launches browser
- Visits reddit.com/r/all
- Extracts top 10 posts with:
  - Title
  - Upvotes
  - Subreddit
  - Link
- Returns structured data

**Example output:**
```json
{
  "site": "Reddit",
  "type": "trending_posts",
  "posts": [
    {
      "rank": 1,
      "title": "NASA announces breakthrough in fusion energy",
      "upvotes": "45.2k",
      "subreddit": "r/science",
      "link": "https://..."
    },
    ...
  ]
}
```

---

### **2. Hacker News - Top Stories**
**Say:** "What's trending on Hacker News"

**Extracts:**
- Top 10 stories
- Titles
- Scores
- Links

---

### **3. GitHub - Trending Repos**
**Say:** "Show me trending GitHub repos"

**Extracts:**
- Trending repositories
- Descriptions
- Star counts
- Links

---

### **4. Product Hunt - New Products**
**Say:** "What's new on Product Hunt"

**Extracts:**
- Today's products
- Upvotes
- Descriptions

---

### **5. News Sites**
**Say:** "Go to CNN and summarize the headlines"

**Extracts:**
- Headlines
- Article snippets
- Categories

---

## 🎯 Example Voice Commands:

### Reddit:
- "What's trending on Reddit today"
- "Show me the top posts on Reddit"
- "Go to Reddit and find AI discussions"

### Hacker News:
- "What's on the front page of Hacker News"
- "Show me top tech news from Hacker News"

### GitHub:
- "What repos are trending on GitHub"
- "Show me popular Python projects on GitHub"

### General:
- "Go to example.com"
- "Visit reddit.com"
- "Open hackernews"

---

## 🤖 How It Works:

```
1. You speak: "What's trending on Reddit"
    ↓
2. Voice recognition converts to text
    ↓
3. Server parses intent: {site: reddit, task: extract_trending}
    ↓
4. Apify actor launches browser
    ↓
5. Browser visits reddit.com
    ↓
6. Actor runs JavaScript to extract post data
    ↓
7. Data structured into JSON
    ↓
8. Sent back to you via WebSocket
    ↓
9. Displayed in beautiful UI
```

---

## 📊 Data You Get:

### **Structured & Clean:**
```json
{
  "site": "Reddit",
  "timestamp": "2025-10-17T10:30:00Z",
  "data": {
    "posts": [
      {
        "rank": 1,
        "title": "Amazing AI breakthrough",
        "upvotes": "42k",
        "subreddit": "r/MachineLearning",
        "link": "https://..."
      }
    ]
  }
}
```

### **Not just HTML:**
- ✅ Parsed data
- ✅ Structured fields
- ✅ Ready to use
- ✅ Can be sent to Stack AI for further analysis

---

## 🚀 Advanced Examples:

### **Multi-site Comparison:**
**Say:** "Compare trending topics on Reddit and Hacker News"

**What happens:**
1. Extracts from Reddit
2. Extracts from HN
3. Compares topics
4. Returns similarities/differences

### **Time-based Tracking:**
**Say:** "Tell me what was trending on Reddit today"

**Future enhancement:**
- Store historical data
- Compare trends over time
- Alert when specific topics trend

### **Smart Summarization:**
**Say:** "Summarize the top 5 Reddit posts"

**With Stack AI:**
- Extracts posts
- Sends to Stack AI
- GPT-4 summarizes
- Returns concise summary

---

## 💡 Why This Is Powerful:

### **1. Real-time Web Intelligence**
- Get trending topics instantly
- No manual browsing
- Voice-controlled

### **2. Structured Data**
- Not raw HTML
- Clean JSON
- Ready for AI processing

### **3. Multi-site Aggregation**
- Reddit + HN + GitHub + more
- All in one command
- Apify handles the complexity

### **4. Scalable**
- Apify infrastructure
- Parallel scraping
- Handle any traffic

---

## 🎬 Demo Script:

**For Apify $1000 Competition:**

1. **Say:** "What's trending on Reddit today"
   - Show real-time extraction
   - Display structured posts
   - Highlight upvotes, subreddits

2. **Say:** "What's on Hacker News"
   - Show different site, same flow
   - Demonstrate adaptability

3. **Say:** "Show me GitHub trending repos"
   - Third site
   - Show consistent data structure

4. **The WOW moment:**
   - All voice-controlled
   - All real-time
   - All structured data
   - Powered by Apify

---

## 🔮 With World Model (Next Step):

When you add CAPTCHA solving:

**Say:** "Find jobs on LinkedIn for senior developers"

**Flow:**
1. Go to LinkedIn jobs
2. Hit CAPTCHA ← **World model solves it**
3. Continue searching
4. Extract job listings
5. Return structured data

**That's the killer demo for Apify!**

---

## ✅ Current Status:

- ✅ Voice recognition working
- ✅ Apify actor created
- ✅ Data extraction working
- ✅ Reddit, HN, GitHub supported
- ⏳ World model (needs Colab setup)
- ⏳ Stack AI integration (optional)

---

## 🧪 Test It Now:

1. Open http://localhost:3000
2. Click microphone
3. Say: "Go to reddit.com"
4. Wait 30-60 seconds
5. See structured trending posts!

**The internet is now voice-controlled! 🎉**
