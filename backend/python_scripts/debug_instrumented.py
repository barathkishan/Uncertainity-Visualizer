import numpy as np
import scipy.stats as stats

# Production-level Monte Carlo simulation for portfolio risk analysis
# Multiple asset classes with correlations, VaR, and scenario analysis

num_simulations = 5000
num_days = 252  # Trading days in a year

# Portfolio parameters
initial_portfolio_value = 1000000
stock_weight = 0.6
bond_weight = 0.3
commodity_weight = 0.1

# Asset return parameters (annual)
stock_return = 0.08
stock_volatility = 0.20
bond_return = 0.03
bond_volatility = 0.05
commodity_return = 0.05
commodity_volatility = 0.25

# Correlation matrix
correlation = np.array([
    [1.0, 0.3, 0.1],
    [0.3, 1.0, -0.2],
    [0.1, -0.2, 1.0]
])

# Convert to daily
daily_stock_return = stock_return / num_days
daily_stock_vol = stock_volatility / np.sqrt(num_days)
daily_bond_return = bond_return / num_days
daily_bond_vol = bond_volatility / np.sqrt(num_days)
daily_commodity_return = commodity_return / num_days
daily_commodity_vol = commodity_volatility / np.sqrt(num_days)

# Storage for results
portfolio_values = []
max_drawdowns = []
sharpe_ratios = []
var_95 = []
cvar_95 = []

for sim in range(num_simulations):
    # Generate correlated random returns using Cholesky decomposition
    cholesky = np.linalg.cholesky(correlation)
    if 'loop_logs' not in globals(): loop_logs = dict()
    loop_logs.setdefault('cholesky', []).append(cholesky)
    random_normals = np.random.standard_normal((num_days, 3))
    if 'loop_logs' not in globals(): loop_logs = dict()
    loop_logs.setdefault('random_normals', []).append(random_normals)
    correlated_returns = np.dot(random_normals, cholesky.T)
    if 'loop_logs' not in globals(): loop_logs = dict()
    loop_logs.setdefault('correlated_returns', []).append(correlated_returns)
    
    # Initialize portfolio components
    stock_value = initial_portfolio_value * stock_weight
    if 'loop_logs' not in globals(): loop_logs = dict()
    loop_logs.setdefault('stock_value', []).append(stock_value)
    bond_value = initial_portfolio_value * bond_weight
    if 'loop_logs' not in globals(): loop_logs = dict()
    loop_logs.setdefault('bond_value', []).append(bond_value)
    commodity_value = initial_portfolio_value * commodity_weight
    if 'loop_logs' not in globals(): loop_logs = dict()
    loop_logs.setdefault('commodity_value', []).append(commodity_value)
    
    daily_portfolio_values = []
    if 'loop_logs' not in globals(): loop_logs = dict()
    loop_logs.setdefault('daily_portfolio_values', []).append(daily_portfolio_values)
    daily_returns = []
    if 'loop_logs' not in globals(): loop_logs = dict()
    loop_logs.setdefault('daily_returns', []).append(daily_returns)
    
    for day in range(num_days):
        # Calculate daily returns for each asset
        stock_daily_return = daily_stock_return + daily_stock_vol * correlated_returns[day, 0]
        if 'loop_logs' not in globals(): loop_logs = dict()
        loop_logs.setdefault('stock_daily_return', []).append(stock_daily_return)
        if 'loop_logs' not in globals(): loop_logs = dict()
        loop_logs.setdefault('stock_daily_return', []).append(stock_daily_return)
        bond_daily_return = daily_bond_return + daily_bond_vol * correlated_returns[day, 1]
        if 'loop_logs' not in globals(): loop_logs = dict()
        loop_logs.setdefault('bond_daily_return', []).append(bond_daily_return)
        if 'loop_logs' not in globals(): loop_logs = dict()
        loop_logs.setdefault('bond_daily_return', []).append(bond_daily_return)
        commodity_daily_return = daily_commodity_return + daily_commodity_vol * correlated_returns[day, 2]
        if 'loop_logs' not in globals(): loop_logs = dict()
        loop_logs.setdefault('commodity_daily_return', []).append(commodity_daily_return)
        if 'loop_logs' not in globals(): loop_logs = dict()
        loop_logs.setdefault('commodity_daily_return', []).append(commodity_daily_return)
        
        # Update asset values
        stock_value *= (1 + stock_daily_return)
        bond_value *= (1 + bond_daily_return)
        commodity_value *= (1 + commodity_daily_return)
        
        # Calculate total portfolio value
        total_value = stock_value + bond_value + commodity_value
        if 'loop_logs' not in globals(): loop_logs = dict()
        loop_logs.setdefault('total_value', []).append(total_value)
        if 'loop_logs' not in globals(): loop_logs = dict()
        loop_logs.setdefault('total_value', []).append(total_value)
        daily_portfolio_values.append(total_value)
        if 'loop_logs' not in globals(): loop_logs = dict()
        loop_logs.setdefault("daily_portfolio_values", []).append(total_value)
        if 'loop_logs' not in globals(): loop_logs = dict()
        loop_logs.setdefault("daily_portfolio_values", []).append(total_value)
        
        if day > 0:
            daily_return = (total_value - daily_portfolio_values[day-1]) / daily_portfolio_values[day-1]
            if 'loop_logs' not in globals(): loop_logs = dict()
            loop_logs.setdefault('daily_return', []).append(daily_return)
            if 'loop_logs' not in globals(): loop_logs = dict()
            loop_logs.setdefault('daily_return', []).append(daily_return)
            daily_returns.append(daily_return)
            if 'loop_logs' not in globals(): loop_logs = dict()
            loop_logs.setdefault("daily_returns", []).append(daily_return)
            if 'loop_logs' not in globals(): loop_logs = dict()
            loop_logs.setdefault("daily_returns", []).append(daily_return)
    
    # Calculate metrics for this simulation
    final_value = daily_portfolio_values[-1]
    if 'loop_logs' not in globals(): loop_logs = dict()
    loop_logs.setdefault('final_value', []).append(final_value)
    portfolio_values.append(final_value)
    if 'loop_logs' not in globals(): loop_logs = dict()
    loop_logs.setdefault("portfolio_values", []).append(final_value)
    
    # Maximum drawdown
    peak = daily_portfolio_values[0]
    if 'loop_logs' not in globals(): loop_logs = dict()
    loop_logs.setdefault('peak', []).append(peak)
    max_dd = 0
    if 'loop_logs' not in globals(): loop_logs = dict()
    loop_logs.setdefault('max_dd', []).append(max_dd)
    for value in daily_portfolio_values:
        if value > peak:
            peak = value
            if 'loop_logs' not in globals(): loop_logs = dict()
            loop_logs.setdefault('peak', []).append(peak)
            if 'loop_logs' not in globals(): loop_logs = dict()
            loop_logs.setdefault('peak', []).append(peak)
        drawdown = (peak - value) / peak
        if 'loop_logs' not in globals(): loop_logs = dict()
        loop_logs.setdefault('drawdown', []).append(drawdown)
        if 'loop_logs' not in globals(): loop_logs = dict()
        loop_logs.setdefault('drawdown', []).append(drawdown)
        if drawdown > max_dd:
            max_dd = drawdown
            if 'loop_logs' not in globals(): loop_logs = dict()
            loop_logs.setdefault('max_dd', []).append(max_dd)
            if 'loop_logs' not in globals(): loop_logs = dict()
            loop_logs.setdefault('max_dd', []).append(max_dd)
    max_drawdowns.append(max_dd)
    if 'loop_logs' not in globals(): loop_logs = dict()
    loop_logs.setdefault("max_drawdowns", []).append(max_dd)
    
    # Sharpe ratio (assuming risk-free rate = 2%)
    if len(daily_returns) > 0:
        avg_return = np.mean(daily_returns)
        if 'loop_logs' not in globals(): loop_logs = dict()
        loop_logs.setdefault('avg_return', []).append(avg_return)
        std_return = np.std(daily_returns)
        if 'loop_logs' not in globals(): loop_logs = dict()
        loop_logs.setdefault('std_return', []).append(std_return)
        if std_return > 0:
            sharpe = (avg_return * num_days - 0.02) / (std_return * np.sqrt(num_days))
            if 'loop_logs' not in globals(): loop_logs = dict()
            loop_logs.setdefault('sharpe', []).append(sharpe)
            sharpe_ratios.append(sharpe)
            if 'loop_logs' not in globals(): loop_logs = dict()
            loop_logs.setdefault("sharpe_ratios", []).append(sharpe)
        else:
            sharpe_ratios.append(0)
    
    # Value at Risk (95% confidence)
    sorted_returns = sorted(daily_returns)
    if 'loop_logs' not in globals(): loop_logs = dict()
    loop_logs.setdefault('sorted_returns', []).append(sorted_returns)
    var_index = int(len(sorted_returns) * 0.05)
    if 'loop_logs' not in globals(): loop_logs = dict()
    loop_logs.setdefault('var_index', []).append(var_index)
    if var_index < len(sorted_returns):
        var_value = -sorted_returns[var_index] * initial_portfolio_value
        if 'loop_logs' not in globals(): loop_logs = dict()
        loop_logs.setdefault('var_value', []).append(var_value)
        var_95.append(var_value)
        if 'loop_logs' not in globals(): loop_logs = dict()
        loop_logs.setdefault("var_95", []).append(var_value)
        
        # Conditional VaR (Expected Shortfall)
        cvar_value = -np.mean(sorted_returns[:var_index]) * initial_portfolio_value if var_index > 0 else 0
        if 'loop_logs' not in globals(): loop_logs = dict()
        loop_logs.setdefault('cvar_value', []).append(cvar_value)
        cvar_95.append(cvar_value)
        if 'loop_logs' not in globals(): loop_logs = dict()
        loop_logs.setdefault("cvar_95", []).append(cvar_value)

# Statistical summary
print("\n=== Portfolio Risk Analysis Results ===")
print(f"Simulations run: {num_simulations}")
print(f"\nFinal Portfolio Value:")
print(f"  Mean: ${np.mean(portfolio_values):,.2f}")
print(f"  Std Dev: ${np.std(portfolio_values):,.2f}")
print(f"  Median: ${np.median(portfolio_values):,.2f}")
print(f"  5th percentile: ${np.percentile(portfolio_values, 5):,.2f}")
print(f"  95th percentile: ${np.percentile(portfolio_values, 95):,.2f}")

print(f"\nMaximum Drawdown:")
print(f"  Mean: {np.mean(max_drawdowns)*100:.2f}%")
print(f"  Max: {np.max(max_drawdowns)*100:.2f}%")

if sharpe_ratios:
    print(f"\nSharpe Ratio:")
    print(f"  Mean: {np.mean(sharpe_ratios):.2f}")
    print(f"  Std Dev: {np.std(sharpe_ratios):.2f}")

if var_95:
    print(f"\nValue at Risk (95%):")
    print(f"  Mean: ${np.mean(var_95):,.2f}")
    
if cvar_95:
    print(f"\nConditional VaR (95%):")
    print(f"  Mean: ${np.mean(cvar_95):,.2f}")

# Probability of profit/loss
profitable_sims = sum(1 for v in portfolio_values if v > initial_portfolio_value)
print(f"\nProbability of Profit: {profitable_sims/num_simulations*100:.2f}%")
