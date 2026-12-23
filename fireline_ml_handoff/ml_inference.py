import os
import joblib
import pandas as pd
import numpy as np

# Exact required feature column order
FEATURE_COLUMNS = ['fuel_density', 'moisture', 'slope_deg', 'wind_toward_target_ms', 'distance_m']
FALLBACK_DEFAULTS = {
    'fuel_density': 0.55,
    'moisture': 0.24,
    'slope_deg': 0.0,
    'wind_toward_target_ms': 0.0,
    'distance_m': 100.0
}

def load_model(model_path='propagation_pipeline_v2.pkl'):
    """
    Loads the frozen propagation pipeline with full internal preprocessing wrapper.
    """
    if not os.path.exists(model_path):
        model_path = os.path.join(os.path.dirname(__file__), model_path)
    return joblib.load(model_path)

def predict_cell_spread(model, features_df):
    """
    Inference wrapper with high-integrity boundary validation and zero-division guardrails.
    
    Args:
        model: Loaded Pipeline estimator
        features_df (pd.DataFrame): DataFrame containing input features.
        
    Returns:
        np.ndarray: Spread probabilities scaled cleanly to [0.0, 1.0]
    """
    # Create high-fidelity copy to protect original dataset state
    df = features_df.copy()
    
    # Ensure column alignment
    for col in FEATURE_COLUMNS:
        if col not in df.columns:
            df[col] = FALLBACK_DEFAULTS[col]
            
    # Order columns exactly
    df = df[FEATURE_COLUMNS]
    
    # Guard against division by zero (moisture == 0.0)
    df['moisture'] = df['moisture'].apply(lambda x: 1e-6 if x == 0.0 else x)
    
    # Impute standard NaNs
    for col in FEATURE_COLUMNS:
        df[col] = df[col].fillna(FALLBACK_DEFAULTS[col])
        
    # Run inference pipeline
    probabilities = model.predict_proba(df)[:, 1]
    return np.clip(probabilities, 0.0, 1.0)
