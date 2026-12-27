# 8. Solo vs. Cooperative Scaling Rules

Cooperative mode is explicitly tuned so **progressing and reaching higher waves is easier than playing solo**:

* **Starting Resources & Population:** Co-op grants `+45` starting Materials and `+2` starting Operatives per additional player beyond 1\.
* **Action Speed Multiplier:** `1 + (playersCount - 1) * 0.35`, accelerating construction and research alongside optional simulated/active co-op teammates.
* **Gentle Threat Scaling:** Threat scales by wave (`1 + (wave - 1) * 0.16`) and a sublinear co-op factor (`1 + (playersCount - 1) * 0.18`), ensuring team output outpaces threat growth.
* **Build Cost Discount:** Co-op applies a `10%` (`0.9x`) Material cost reduction on structures.
