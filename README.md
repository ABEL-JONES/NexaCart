# 🛒 NexaCart – AI-Powered Intelligent Shopping Assistant

### Discover Smarter. Compare Better. Shop with Confidence.

NexaCart is an AI-powered intelligent shopping platform designed to transform the traditional online shopping experience. It combines e-commerce functionality with Generative AI and Retrieval-Augmented Generation (RAG) to help customers discover products, compare specifications, understand product features, and make informed purchasing decisions.

Unlike traditional e-commerce platforms that primarily rely on filters and keyword-based searches, NexaCart introduces an intelligent shopping assistant that understands natural-language queries and provides contextual, product-specific answers using product information and uploaded documentation.

---

## 🚀 Project Overview

Online shoppers often struggle to identify the right product, compare technical specifications, understand product features, and find reliable information before making a purchase.

NexaCart addresses these challenges by integrating an AI-powered shopping assistant directly into an e-commerce platform.

Users can interact with the assistant conversationally, ask questions about products, compare multiple products, and retrieve information from associated product documents.

The platform also provides administrators with tools to manage products, inventory, and product-related documentation.

---

## ✨ Key Features

### 🛍️ 1. E-Commerce Platform
- Browse products across multiple categories.
- Search and discover products.
- View detailed product information.
- Access product pricing and availability.
- Explore product images and descriptions.
- Manage shopping-related activities.

### 🤖 2. AI Shopping Assistant
- Natural-language interaction with an AI shopping assistant.
- Ask questions about products and their specifications.
- Receive contextual and product-specific responses.
- Get assistance with product discovery and purchasing decisions.
- Maintain conversational context for follow-up questions.

### 🧠 3. Retrieval-Augmented Generation (RAG)
NexaCart implements a RAG-based architecture to improve the accuracy and relevance of AI-generated responses.

Key capabilities:
- Extract information from uploaded PDF and TXT documents.
- Split extracted content into manageable text chunks.
- Generate semantic embeddings using Sentence Transformers.
- Store and retrieve relevant information using ChromaDB.
- Provide retrieved context to the Gemini model.
- Generate responses grounded in relevant product documentation.

### 📄 4. Product Document Management
- Upload PDF and TXT documents.
- Associate documents with specific products.
- Extract and process document content.
- Index documents for semantic retrieval.
- Monitor indexing status.
- Retry failed indexing operations.
- Reindex documents when required.
- Manage product documentation through the admin interface.

### ⚖️ 5. Intelligent Product Comparison
- Compare products based on their available information.
- Understand differences between product specifications.
- Identify important features and characteristics.
- Make better purchasing decisions through AI-assisted comparisons.

### 🔍 6. Contextual Retrieval
- Understand follow-up questions.
- Maintain relevant conversational context.
- Identify previously discussed products.
- Improve retrieval using conversation history.
- Avoid unnecessary repeated information retrieval.

### 👨‍💻 7. Admin Dashboard
- Manage products and categories.
- Add, update, and manage product information.
- Monitor product inventory.
- Manage product-related documents.
- Control document indexing and reindexing.
- Maintain product information used by the AI assistant.

---

## 🛠️ Technology Stack

| Category | Technologies |
|---|---|
| Frontend | React.js, JavaScript, HTML5, CSS3 |
| Frontend Build Tool | Vite |
| Backend | Python, Django |
| API Development | Django REST Framework |
| AI Integration | Google Gemini API |
| Vector Database | ChromaDB |
| Embeddings | Sentence Transformers |
| Retrieval Architecture | Retrieval-Augmented Generation (RAG) |
| Database | Configured Django database |
| Version Control | Git, GitHub |

---

## 🏗️ System Architecture

NexaCart follows a full-stack architecture that connects the React frontend with a Django REST API backend and an AI-powered retrieval system.

### Application Flow

```text
                 USER
                   |
                   v
          REACT FRONTEND
                   |
                   v
           DJANGO REST API
                   |
          +--------+---------+
          |                  |
          v                  v
    E-COMMERCE          AI ASSISTANT
    FUNCTIONALITY            |
                             v
                    CONTEXTUAL RETRIEVAL
                             |
                             v
                     SENTENCE TRANSFORMERS
                             |
                             v
                         CHROMADB
                             |
                             v
                    RETRIEVED CONTEXT
                             |
                             v
                       GEMINI API
                             |
                             v
                    AI-GENERATED ANSWER
                             |
                             v
                     REACT FRONTEND
```

### RAG Document Processing Flow

```text
       PRODUCT DOCUMENT
          (PDF / TXT)
               |
               v
        TEXT EXTRACTION
               |
               v
          TEXT CHUNKING
               |
               v
       SENTENCE TRANSFORMERS
               |
               v
        VECTOR EMBEDDINGS
               |
               v
            CHROMADB
               |
               v
       SEMANTIC RETRIEVAL
               |
               v
       RELEVANT DOCUMENT
            CONTEXT
               |
               v
           GEMINI API
               |
               v
       CONTEXTUAL RESPONSE
```

---

## 🧠 How the AI Shopping Assistant Works

The AI assistant uses Retrieval-Augmented Generation to provide answers based on relevant product information.

The process involves:

1. **User Query:** The customer asks a question through the React interface.
2. **API Request:** The query is sent to the Django backend.
3. **Context Resolution:** The backend identifies relevant conversational context and previously discussed products.
4. **Semantic Retrieval:** Relevant information is retrieved from ChromaDB.
5. **Context Preparation:** Retrieved information is prepared for the language model.
6. **AI Generation:** Google Gemini generates a response using the available context.
7. **Response Delivery:** The generated answer is returned to the frontend and displayed to the customer.

This approach helps the assistant provide more relevant answers than relying exclusively on general-purpose AI knowledge.

---

## 💡 What Makes NexaCart Different?

Traditional e-commerce platforms primarily focus on displaying products and allowing users to search through predefined filters.

NexaCart introduces an additional intelligent layer.

| Traditional E-Commerce | NexaCart |
|---|---|
| Keyword-based product discovery | AI-assisted product discovery |
| Manual product comparison | Intelligent product comparison |
| Static product descriptions | Conversational product assistance |
| Users manually search specifications | AI retrieves relevant specifications |
| Limited contextual interaction | Context-aware conversations |
| Product information displayed separately | Product documentation integrated with AI |

NexaCart aims to make online shopping more informative, interactive, and personalized.

---

## 📂 Project Components

The application consists of three major components:

**1. Frontend**
- React-based user interface.
- Product browsing and discovery.
- AI shopping assistant interface.
- Product comparison experience.
- Administrative interfaces.

**2. Backend**
- Django application.
- Django REST Framework APIs.
- Product and category management.
- Document processing and indexing.
- AI assistant integration.
- Contextual retrieval services.

**3. AI and Retrieval Engine**
- Google Gemini API integration.
- Sentence Transformers for embeddings.
- ChromaDB for vector storage.
- Semantic document retrieval.
- Context-aware query processing.

---

## ⚙️ Installation and Setup

### Prerequisites

Make sure you have installed:

- Python 3.x
- Node.js and npm
- Git
- Google Gemini API key

### 1. Clone the Repository

```bash
git clone https://github.com/ABEL-JONES/NexaCart.git
```

```bash
cd NexaCart
```

### 2. Backend Setup

Navigate to the backend directory:

```bash
cd backend
```

Create a virtual environment:

```bash
python -m venv venv
```

Activate the environment on Windows:

```bash
venv\Scripts\activate
```

Install dependencies:

```bash
pip install -r requirements.txt
```

Configure the backend environment variables in a `.env` file.

Example configuration:

```env
SECRET_KEY=your_django_secret_key
DEBUG=True

GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=your_configured_gemini_model

DB_NAME=your_database_name
DB_USER=your_database_user
DB_PASSWORD=your_database_password
DB_HOST=localhost
DB_PORT=your_database_port
```

Use the database settings configured in your project. Remove unused variables if your configuration does not require them.

Apply migrations:

```bash
python manage.py migrate
```

Start the Django development server:

```bash
python manage.py runserver
```

Backend runs at:

`http://127.0.0.1:8000/`

### 3. Frontend Setup

Open another terminal and navigate to the frontend directory:

```bash
cd frontend
```

Install dependencies:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

Vite will display the frontend development URL in your terminal.

**Note:** The directory names and environment variables above should match your actual project configuration.

---

## 🔐 Security Considerations

- Keep API keys inside backend environment variables.
- Never expose Gemini API credentials in frontend code.
- Do not commit `.env` files to GitHub.
- Add sensitive configuration files to `.gitignore`.
- Use appropriate authentication and authorization for protected operations.
- Validate uploaded documents before processing.

---

## 🔮 Future Enhancements

Potential areas for further development include:

- Personalized product recommendations.
- Advanced product comparison using structured specifications.
- Improved AI-powered product search.
- Shopping preference analysis.
- Enhanced conversational memory.
- Product recommendation based on customer requirements.
- Integration with additional e-commerce services.
- Performance optimization for large product catalogs.

---

## 👨‍💻 Developer

**Abel Jones**

B.Tech – Artificial Intelligence and Data Science

Interested in Full Stack Development, Python, Django, React, and Artificial Intelligence.

- GitHub: [ABEL-JONES](https://github.com/ABEL-JONES)
- LinkedIn: [Abel Jones](https://linkedin.com/in/abel-jones-a066ba374)

---

## 📜 License

This project is developed for educational, portfolio, and demonstration purposes.

---

### NexaCart

**Making Online Shopping Smarter with Artificial Intelligence.**