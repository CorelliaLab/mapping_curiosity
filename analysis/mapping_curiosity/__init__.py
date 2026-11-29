"""Analysis tools for Mapping Curiosity session files.

Load sessions, compute per-stage metrics, and fit choice models of how
participants pick their next cell, to see how search strategy changes as
they learn.
"""

from .world import CubeSphere
from .session import load_session, Session, StageData
from .field import compute_field
from .metrics import stage_metrics
from .models import MODELS, fit_stage, decisions_for_stage

__all__ = [
    "CubeSphere",
    "load_session",
    "Session",
    "StageData",
    "compute_field",
    "stage_metrics",
    "MODELS",
    "fit_stage",
    "decisions_for_stage",
]
