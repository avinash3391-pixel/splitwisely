FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 APP_ENV=production
WORKDIR /app
RUN groupadd --system splitwisely && useradd --system --gid splitwisely --home /app splitwisely
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY apple_oidc.py excel_report.py server.py google_oidc.py account_group_routes.py receipt_fx_routes.py audit_database.py migrate_v2.py ./
USER splitwisely
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health',timeout=4)"
CMD ["python","-m","uvicorn","server:app","--host","0.0.0.0","--port","8000","--no-access-log"]
