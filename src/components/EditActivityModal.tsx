import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { invalidateActivityQueries, useUpdateActivity } from "../hooks/useActivityData";
import { useNavigate } from "react-router-dom";
import { Dialog, DialogTitle, DialogContent, DialogActions, Button, Box, Alert, CircularProgress } from "@mui/material";
import type { AxiosError } from "axios";

import { deleteActivity } from "../api";
import { EffortSelector } from "./PerceivedEffort";
import { ActivityDescriptionField } from "./ActivityDescription";
import { FormField } from "./ui";
import type { Activity, ActivityUpdate } from "../types";

interface EditActivityModalProps {
  open: boolean;
  focusDescription?: boolean;
  onClose: () => void;
  activity: Activity;
}

const EditActivityModal = ({ open, onClose, activity, focusDescription = false }: EditActivityModalProps) => {
  const [title, setTitle] = useState(activity.title);
  const [description, setDescription] = useState(activity.description ?? "");
  const [effort, setEffort] = useState(activity.perceived_effort ?? null);
  const [race, setRace] = useState(activity.race);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const updateMutation = useUpdateActivity(activity.id);
  const deleteMutation = useMutation({
    mutationFn: () => deleteActivity(activity.id),
    onSuccess: () => {
      invalidateActivityQueries(queryClient);

      onClose();
      setError(null);
      navigate("/activities");
    },
    onError: (error: AxiosError<{ detail: string }>) => {
      setError(error.response?.data?.detail || "Failed to delete activity");
      setConfirmDelete(false);
    },
  });

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();

    if (!title.trim()) {
      setError("Please enter a title");
      return;
    }

    setError(null);

    const updates: ActivityUpdate = {};
    const trimmedTitle = title.trim();
    if (trimmedTitle !== activity.title) {
      updates.title = trimmedTitle;
    }
    if (description.trim() !== (activity.description ?? "").trim()) {
      updates.description = description.trim() || null;
    }
    if (effort !== (activity.perceived_effort ?? null)) updates.perceived_effort = effort;
    if (race !== activity.race) {
      updates.race = race;
    }

    if (Object.keys(updates).length === 0) {
      onClose();
      return;
    }

    updateMutation.mutate(updates, {
      onSuccess: () => {
        onClose();
        setError(null);
      },
      onError: (error) => {
        const detail = error.response?.data?.detail;
        setError(typeof detail === "string" ? detail : "Failed to update activity");
      },
    });
  };

  const handleDelete = () => {
    if (confirmDelete) {
      deleteMutation.mutate();
    } else {
      setConfirmDelete(true);
    }
  };

  const handleClose = () => {
    if (updateMutation.isPending || deleteMutation.isPending) return;
    setTitle(activity.title);
    setDescription(activity.description ?? "");
    setRace(activity.race);
    setEffort(activity.perceived_effort ?? null);
    setError(null);
    setConfirmDelete(false);
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      maxWidth="sm"
      fullWidth
      slotProps={{
        paper: { sx: { mx: { xs: 1.5, sm: 4 }, width: { xs: "calc(100% - 24px)", sm: "calc(100% - 64px)" } } },
      }}
    >
      <DialogTitle>Edit Activity</DialogTitle>
      <DialogContent>
        {error && (
          <Alert severity="error" sx={{ mb: 3 }}>
            {error}
          </Alert>
        )}

        <Box
          component="form"
          onSubmit={handleSubmit}
          sx={{ display: "flex", flexDirection: "column", gap: { xs: 2, sm: 3 }, pt: 1 }}
        >
          <FormField
            type="text"
            label="Activity Title"
            value={title}
            onChange={(value) => setTitle(value as string)}
            required
            disabled={updateMutation.isPending || deleteMutation.isPending}
            placeholder="Enter activity title"
          />

          <ActivityDescriptionField
            value={description}
            onChange={setDescription}
            disabled={updateMutation.isPending || deleteMutation.isPending}
            autoFocus={focusDescription}
          />

          <EffortSelector
            value={effort}
            onChange={setEffort}
            disabled={updateMutation.isPending || deleteMutation.isPending}
          />
          <FormField
            type="checkbox"
            label="Race"
            checkboxProps={{
              checked: race,
              onChange: (e) => setRace(e.target.checked),
            }}
            disabled={updateMutation.isPending || deleteMutation.isPending}
          />
        </Box>
      </DialogContent>
      <DialogActions
        disableSpacing
        sx={{
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 1,
          "& button": { px: { xs: 1, sm: 2 }, minWidth: 0 },
        }}
      >
        <Button
          onClick={handleDelete}
          color={confirmDelete ? "error" : "inherit"}
          disabled={updateMutation.isPending || deleteMutation.isPending}
        >
          {deleteMutation.isPending ? (
            <>
              <CircularProgress size={20} sx={{ mr: 1 }} />
              Deleting...
            </>
          ) : confirmDelete ? (
            "Confirm Delete?"
          ) : (
            "Delete"
          )}
        </Button>
        <Box sx={{ display: "flex", ml: "auto", flexWrap: "wrap", justifyContent: "flex-end" }}>
          <Button onClick={handleClose} disabled={updateMutation.isPending || deleteMutation.isPending} sx={{ mr: 1 }}>
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            variant="contained"
            disabled={updateMutation.isPending || deleteMutation.isPending || !title.trim()}
          >
            {updateMutation.isPending ? (
              <>
                <CircularProgress size={20} sx={{ mr: 1 }} />
                Updating...
              </>
            ) : (
              "Update Activity"
            )}
          </Button>
        </Box>
      </DialogActions>
    </Dialog>
  );
};

export default EditActivityModal;
