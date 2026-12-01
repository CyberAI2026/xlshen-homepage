location = /api/scholar-metrics {
    alias /var/lib/xlshen-scholar/metrics.json;
    default_type application/json;
    add_header Cache-Control "public, max-age=600";
}
