import os

# Define the file contents
files = {
    "obolo-translator/requirements.txt": """fastapi
uvicorn
httpx
""",
    
    "obolo-translator/main.py": """from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel
import os
import httpx

app = FastAPI(title="Obolo Translator API")

# Serve static files (HTML, CSS, JS)
app.mount("/static", StaticFiles(directory="static"), name="static")

# Pydantic model for incoming requests
class TranslateRequest(BaseModel):
    text: str
    source_lang: str
    target_lang: str

@app.get("/")
async def read_index():
    \"\"\"Serve the main HTML page.\"\"\"
    return FileResponse("static/index.html")

@app.post("/api/translate")
async def translate(req: TranslateRequest):
    \"\"\"
    Main translation endpoint.
    Currently supports English -> Obolo via Hugging Face.
    \"\"\"
    if not req.text.strip():
        raise HTTPException(status_code=400, detail="Text cannot be empty.")

    # 1. English to Obolo
    if req.source_lang == "en" and req.target_lang == "obolo":
        hf_token = os.environ.get("HF_TOKEN")
        if not hf_token:
            raise HTTPException(status_code=500, detail="Server configuration error: Missing Hugging Face token.")

        async with httpx.AsyncClient() as client:
            try:
                response = await client.post(
                    "https://api-inference.huggingface.co/models/GoogleCalc/obolo-ai-translation",
                    headers={"Authorization": f"Bearer {hf_token}"},
                    json={"inputs": req.text},
                    timeout=30.0
                )
                data = response.json()

                # Check if model is loading (Hugging Face specific behavior)
                if isinstance(data, dict) and "error" in data and "loading" in data["error"].lower():
                    raise HTTPException(status_code=503, detail="AI model is warming up. Please try again in a few seconds.")
                
                # Extract translation
                if isinstance(data, list) and len(data) > 0:
                    return {"translation": data[0].get("generated_text", "")}
                else:
                    raise HTTPException(status_code=500, detail="Unexpected response format from AI model.")

            except httpx.TimeoutException:
                raise HTTPException(status_code=504, detail="Translation request timed out. Please try again.")
            except Exception as e:
                raise HTTPException(status_code=500, detail=f"Translation failed: {str(e)}")

    # 2. Obolo to English (Placeholder for now)
    elif req.source_lang == "obolo" and req.target_lang == "en":
        return {"translation": "[Obolo to English translation is currently in development. Stay tuned!]"}

    else:
        raise HTTPException(status_code=400, detail="Unsupported language pair.")
""",

    "obolo-translator/static/index.html": """<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Obolo Translator</title>
    <link rel="stylesheet" href="/static/style.css">
</head>
<body>
    <!-- Header -->
    <header>
        <div class="logo">
            <span class="logo-icon">🌍</span> Obolo Translate
        </div>
        <button class="sign-in-btn">Sign In</button>
    </header>

    <!-- Main Content -->
    <main>
        <div class="hero-text">
            <h1>Translate Between <br><span class="highlight">Obolo & English</span></h1>
            <p>Experience seamless, culturally accurate translations in seconds.</p>
        </div>

        <!-- Translation Card -->
        <div class="translation-card">
            <!-- Top Controls (Language Selectors) -->
            <div class="controls">
                <select id="source-lang" class="lang-select">
                    <option value="en">English</option>
                    <option value="obolo">Obolo</option>
                </select>
                <button id="swap-btn" class="swap-btn" title="Swap Languages">⇄</button>
                <select id="target-lang" class="lang-select">
                    <option value="obolo">Obolo</option>
                    <option value="en">English</option>
                </select>
            </div>

            <!-- Text Areas -->
            <div class="text-areas">
                <div class="input-group">
                    <label id="source-label">FROM: ENGLISH</label>
                    <textarea id="source-text" placeholder="Type something to translate..." maxlength="300"></textarea>
                    <span id="char-count" class="char-count">0 / 300</span>
                </div>
                <div class="input-group">
                    <label id="target-label">TO: OBOLO</label>
                    <textarea id="target-text" placeholder="Translation will appear here..." readonly></textarea>
                </div>
            </div>

            <!-- Action Button -->
            <button id="translate-btn" class="translate-btn">
                Translate Now ⚡
            </button>
            <div id="error-message" class="error-message"></div>
        </div>
    </main>

    <script src="/static/script.js"></script>
</body>
</html>
""",

    "obolo-translator/static/style.css": """:root {
    --primary-bg: #fdf6e3;
    --card-bg: #fffaf0;
    --text-dark: #2c3e50;
    --accent-orange: #e67e22;
    --accent-green: #27ae60;
    --border-color: #e0d6c8;
}

* {
    box-sizing: border-box;
    margin: 0;
    padding: 0;
    font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
}

body {
    background-color: var(--primary-bg);
    color: var(--text-dark);
    display: flex;
    flex-direction: column;
    min-height: 100vh;
}

/* Header */
header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 1.5rem 3rem;
    border-bottom: 1px solid var(--border-color);
    background-color: var(--card-bg);
}

.logo {
    font-size: 1.5rem;
    font-weight: bold;
    display: flex;
    align-items: center;
    gap: 0.5rem;
}

.sign-in-btn {
    background-color: var(--accent-orange);
    color: white;
    border: none;
    padding: 0.5rem 1.5rem;
    border-radius: 20px;
    font-weight: bold;
    cursor: pointer;
}

/* Main Content */
main {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 3rem 1rem;
}

.hero-text {
    text-align: center;
    margin-bottom: 3rem;
}

.hero-text h1 {
    font-size: 2.5rem;
    line-height: 1.2;
    margin-bottom: 1rem;
}

.highlight {
    color: var(--accent-orange);
}

/* Translation Card */
.translation-card {
    background-color: var(--card-bg);
    border-radius: 20px;
    padding: 2rem;
    box-shadow: 0 10px 30px rgba(0,0,0,0.05);
    width: 100%;
    max-width: 900px;
}

/* Controls */
.controls {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 1rem;
    margin-bottom: 2rem;
}

.lang-select {
    padding: 0.75rem 1.5rem;
    border: 1px solid var(--border-color);
    border-radius: 10px;
    background-color: white;
    font-size: 1rem;
    cursor: pointer;
}

.swap-btn {
    background: var(--accent-orange);
    color: white;
    border: none;
    border-radius: 50%;
    width: 40px;
    height: 40px;
    font-size: 1.2rem;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
}

/* Text Areas */
.text-areas {
    display: flex;
    gap: 1.5rem;
    margin-bottom: 2rem;
}

.input-group {
    flex: 1;
    display: flex;
    flex-direction: column;
    position: relative;
}

.input-group label {
    font-size: 0.85rem;
    font-weight: bold;
    color: #7f8c8d;
    margin-bottom: 0.5rem;
    letter-spacing: 1px;
}

textarea {
    width: 100%;
    height: 150px;
    padding: 1rem;
    border: 1px solid var(--border-color);
    border-radius: 10px;
    resize: none;
    font-size: 1rem;
    background-color: white;
}

textarea:focus {
    outline: none;
    border-color: var(--accent-orange);
}

.char-count {
    position: absolute;
    bottom: 10px;
    right: 15px;
    font-size: 0.8rem;
    color: #bdc3c7;
}

/* Button */
.translate-btn {
    width: 100%;
    padding: 1rem;
    background: linear-gradient(90deg, var(--accent-orange), var(--accent-green));
    color: white;
    border: none;
    border-radius: 10px;
    font-size: 1.1rem;
    font-weight: bold;
    cursor: pointer;
    transition: opacity 0.2s;
}

.translate-btn:hover {
    opacity: 0.9;
}

.translate-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
}

/* Error Message */
.error-message {
    color: #e74c3c;
    text-align: center;
    margin-top: 1rem;
    font-size: 0.9rem;
}

/* Mobile Responsiveness */
@media (max-width: 768px) {
    .text-areas {
        flex-direction: column;
    }
    .hero-text h1 {
        font-size: 2rem;
    }
    header {
        padding: 1rem;
    }
}
""",

    "obolo-translator/static/script.js": """// DOM Elements
const sourceText = document.getElementById('source-text');
const targetText = document.getElementById('target-text');
const sourceLang = document.getElementById('source-lang');
const targetLang = document.getElementById('target-lang');
const translateBtn = document.getElementById('translate-btn');
const swapBtn = document.getElementById('swap-btn');
const charCount = document.getElementById('char-count');
const sourceLabel = document.getElementById('source-label');
const targetLabel = document.getElementById('target-label');
const errorMessage = document.getElementById('error-message');

// Update character count
sourceText.addEventListener('input', () => {
    const length = sourceText.value.length;
    charCount.textContent = `${length} / 300`;
    errorMessage.textContent = ''; // Clear errors on typing
});

// Swap languages
swapBtn.addEventListener('click', () => {
    const tempLang = sourceLang.value;
    sourceLang.value = targetLang.value;
    targetLang.value = tempLang;

    // Update labels
    updateLabels();
    
    // Swap text if there's text in the target area
    if (targetText.value && !targetText.value.includes('[')) {
        const tempText = sourceText.value;
        sourceText.value = targetText.value;
        targetText.value = tempText;
        sourceText.dispatchEvent(new Event('input'));
    }
});

// Update Labels based on selection
function updateLabels() {
    sourceLabel.textContent = `FROM: ${sourceLang.options[sourceLang.selectedIndex].text.toUpperCase()}`;
    targetLabel.textContent = `TO: ${targetLang.options[targetLang.selectedIndex].text.toUpperCase()}`;
}

// Listen for language changes to update labels
sourceLang.addEventListener('change', updateLabels);
targetLang.addEventListener('change', updateLabels);

// Main Translation Function
translateBtn.addEventListener('click', async () => {
    const text = sourceText.value.trim();
    if (!text) {
        errorMessage.textContent = "Please enter some text to translate.";
        return;
    }

    // UI Loading state
    translateBtn.disabled = true;
    translateBtn.textContent = "Translating...";
    errorMessage.textContent = "";
    targetText.value = "";

    try {
        const response = await fetch('/api/translate', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                text: text,
                source_lang: sourceLang.value,
                target_lang: targetLang.value
            })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.detail || "Translation failed");
        }

        targetText.value = data.translation;

    } catch (error) {
        errorMessage.textContent = error.message;
    } finally {
        // Reset UI
        translateBtn.disabled = false;
        translateBtn.textContent = "Translate Now ⚡";
    }
});

// Initialize labels on load
updateLabels();
"""
}

# Create folders and files
def setup_project():
    print("🚀 Starting setup...")
    for filepath, content in files.items():
        # Create directory if it doesn't exist
        directory = os.path.dirname(filepath)
        if directory and not os.path.exists(directory):
            os.makedirs(directory)
            print(f"📁 Created directory: {directory}")
        
        # Write file
        with open(filepath, 'w', encoding='utf-8') as f:
            f.write(content)
            print(f"📄 Created file: {filepath}")
    
    print("\n✅ Setup complete!")
    print("\nNext steps:")
    print("1. cd obolo-translator")
    print("2. pip install -r requirements.txt")
    print("3. Get your Hugging Face token from https://huggingface.co/settings/tokens")
    print("4. Set it as an environment variable:")
    print("   - Mac/Linux: export HF_TOKEN='your_token_here'")
    print("   - Windows: set HF_TOKEN='your_token_here'")
    print("5. Run the server: uvicorn main:app --reload")
    print("6. Open http://127.0.0.1:8000 in your browser")

if __name__ == "__main__":
    setup_project()