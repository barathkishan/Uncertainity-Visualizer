import numpy as np

num_simulations = 2000
results = {
    "price": [],
    "volatility": [],
    "profit": [],
    "loss": [],
    "risk": [],
    "score": []
}

for i in range(num_simulations):
    price = np.random.normal(100, 10)
    volatility = np.random.uniform(0.1, 0.5)
    profit = price * (1 + np.random.normal(0.05, 0.02))
    loss = price * (1 - np.random.normal(0.03, 0.01))
    risk = volatility * np.random.normal(1, 0.2)
    score = profit - loss - risk

    results["price"].append(price)
    results["volatility"].append(volatility)
    results["profit"].append(profit)
    results["loss"].append(loss)
    results["risk"].append(risk)
    results["score"].append(score)

# Final summary
for key, values in results.items():
    print(f"{key}: mean={np.mean(values):.2f}, std={np.std(values):.2f}")