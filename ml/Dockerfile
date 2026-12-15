FROM python:3.11-slim
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*
WORKDIR /app/ml
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
ENV PYTHONPATH=/app/ml/src
EXPOSE 8000
CMD ["uvicorn", "gridsentinel.api.main:app", "--host", "0.0.0.0", "--port", "8000"]
