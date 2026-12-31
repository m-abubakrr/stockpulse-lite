FROM python:3.11-slim

WORKDIR /app
COPY backend/requirements.txt /app/backend/requirements.txt
RUN pip install --no-cache-dir -r /app/backend/requirements.txt
COPY backend/main.py /app/backend/main.py
COPY backend/rag.py /app/backend/rag.py
COPY backend/data/ /app/backend/data/
COPY backend/models/ /app/backend/models/
COPY backend/faiss_index/ /app/backend/faiss_index/
COPY knowledge_base /app/knowledge_base
WORKDIR /app/backend
ENV PYTHONPATH=/app/backend
EXPOSE 8000
CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}"]
