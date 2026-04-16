# SKIN OPS — Usage Guide

SKIN OPS is a tactical skin intelligence dashboard. It calculates a real-time **Barrier Health Score** to tell you exactly which actives are safe to use on any given day, based on your symptoms, recent routine, and environment.

---

## Running the App

**Prerequisites:** Node.js

```bash
npm install
npm run dev
```

Then open the local URL shown in your terminal (typically `http://localhost:5173`).

> A Gemini API key is required for the AI product scanning feature. Set `GEMINI_API_KEY` in a `.env.local` file at the project root.

---

## Understanding Your Barrier Health Score

The score (0–100) represents how resilient your skin barrier is right now.

| Score | Status | What it means |
|-------|--------|----------------|
| 76–100 | **Resilient** | Barrier is strong. Most actives are safe. |
| 56–75 | **Stable** | Minor stress. Proceed with caution on strong actives. |
| 31–55 | **Compromised** | Barrier is stressed. Avoid harsh actives. |
| 0–30 | **Critical** | Emergency mode. No actives. Gentle products only. |

The score starts at 100 and is adjusted by:
- **Penalties:** Active symptoms (burning = −30, stinging = −25, peeling = −15, redness = −10, dryness = −5)
- **Environment:** Low humidity (<25%) or high UV (>7) each apply a −5 decay
- **Recovery:** Rest days (no actives) add +10; consistent sunscreen streaks add +5

---

## Screens

### Ops (Dashboard)
The home screen. Shows:
- Your current **Barrier Health Score** gauge
- Live **environment stats** (UV Index, Humidity)
- **Symptom Pulse** — tap `+` to log how your skin feels right now
- **Priority Decisions** — quick GO/NO-GO for your active products

**Daily use:** Open the app, tap `+` on Symptom Pulse, toggle any symptoms you're experiencing. Your score updates instantly and all product recommendations refresh.

### Safe (My Shelf)
A full list of your products, grouped by category (cleansers, actives, moisturizers, sunscreen), each showing:
- A colored dot: **green** (safe), **yellow** (caution), **red** (avoid today)
- The reason for the decision
- A tactical recommendation

Hover over a product card and tap the trash icon to remove it.

### + (Add Product)
Two ways to add a product:
1. **AI Scan** — tap the camera area and select a photo of the product bottle. The AI identifies the name, category, and active ingredients automatically.
2. **Manual Entry** — tap "Manual Entry" to type in the details yourself.

### Log (Mission Logs)
A history of all symptom check-ins recorded during the session. Each entry shows what was logged and when.

### Profile (Agent Profile)
Shows your profile (name, skin goals). Use the **RESET LOCAL AGENT DATA** button to wipe all products and symptoms back to defaults.

---

## Product Status Explained

| Status | Meaning |
|--------|---------|
| **GREEN** | Safe to use today |
| **YELLOW** | Use with caution — conditions reduce effectiveness or increase risk |
| **RED** | Avoid today — your barrier or environment makes this unsafe |

### Key conflict rules the engine enforces:
- **Retinoid + Benzoyl Peroxide** → RED (chemical conflict)
- **Vitamin C + AHA/BHA** → YELLOW (low pH overload)
- **Shaving day** → All exfoliants are RED for 12 hours
- **UV Index 7+** → Retinoids flagged YELLOW/RED (PM use only)
- **Humidity <25%** → Hyaluronic Acid flagged YELLOW (apply to damp skin)

---

## Disclaimer

SKIN OPS is an informational tool. It does not provide medical advice or diagnoses. If you experience severe swelling, bleeding, weeping, spreading rash, or signs of infection, seek professional medical care immediately.
