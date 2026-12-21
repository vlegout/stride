import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import ListItemText from "@mui/material/ListItemText";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import DeleteIcon from "@mui/icons-material/Delete";

import { MCP_URL, createApiToken, deleteApiToken, fetchApiTokens } from "../api";
import type { ApiToken } from "../types";

const formatDay = (value: string): string => new Date(value).toLocaleDateString();

const CopyField = ({ label, value }: { label: string; value: string }) => (
  <TextField
    label={label}
    value={value}
    fullWidth
    size="small"
    margin="dense"
    slotProps={{
      input: {
        readOnly: true,
        sx: { fontFamily: "monospace" },
        endAdornment: (
          <Tooltip title="Copy">
            <IconButton aria-label={`Copy ${label}`} onClick={() => navigator.clipboard?.writeText(value)}>
              <ContentCopyIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        ),
      },
    }}
  />
);

const ApiTokens = () => {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [created, setCreated] = useState<string | null>(null);

  const tokens = useQuery({ queryKey: ["apiTokens"], queryFn: fetchApiTokens });

  const createMutation = useMutation({
    mutationFn: createApiToken,
    onSuccess: (token) => {
      setCreated(token.token);
      setName("");
      queryClient.invalidateQueries({ queryKey: ["apiTokens"] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteApiToken,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["apiTokens"] }),
  });

  return (
    <Box sx={{ mt: 4 }}>
      <Typography variant="subtitle1">AI assistants (MCP)</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        Let Claude, ChatGPT or another MCP client read your activities. Add the server URL as a custom connector and
        send an API token as a bearer token. Tokens are read-only and only work for this endpoint.
      </Typography>
      <CopyField label="MCP server URL" value={MCP_URL} />

      <Box
        component="form"
        sx={{ display: "flex", gap: 1, mt: 2 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) createMutation.mutate(name.trim());
        }}
      >
        <TextField
          label="Token name"
          placeholder="e.g. Claude Desktop"
          size="small"
          value={name}
          onChange={(e) => setName(e.target.value)}
          slotProps={{ htmlInput: { maxLength: 100 } }}
          sx={{ flex: 1 }}
        />
        <Button type="submit" variant="contained" disabled={!name.trim() || createMutation.isPending}>
          Create token
        </Button>
      </Box>

      {createMutation.isError && (
        <Alert severity="error" sx={{ mt: 2 }}>
          Could not create the token.
        </Alert>
      )}

      {created && (
        <Alert severity="success" sx={{ mt: 2 }} onClose={() => setCreated(null)}>
          Copy this token now: it will not be shown again.
          <CopyField label="API token" value={created} />
        </Alert>
      )}

      {tokens.isError && (
        <Alert severity="error" sx={{ mt: 2 }}>
          Could not load your tokens.
        </Alert>
      )}

      {tokens.data && tokens.data.length > 0 && (
        <List dense sx={{ mt: 1 }}>
          {tokens.data.map((token: ApiToken) => (
            <ListItem
              key={token.id}
              disableGutters
              secondaryAction={
                <Tooltip title="Revoke">
                  <IconButton
                    edge="end"
                    aria-label={`Revoke ${token.name}`}
                    disabled={deleteMutation.isPending}
                    onClick={() => {
                      if (window.confirm(`Revoke the token "${token.name}"? Clients using it will lose access.`)) {
                        deleteMutation.mutate(token.id);
                      }
                    }}
                  >
                    <DeleteIcon />
                  </IconButton>
                </Tooltip>
              }
            >
              <ListItemText
                primary={token.name}
                secondary={`${token.prefix}… · created ${formatDay(token.created_at)} · ${
                  token.last_used_at ? `last used ${formatDay(token.last_used_at)}` : "never used"
                }`}
              />
            </ListItem>
          ))}
        </List>
      )}
    </Box>
  );
};

export default ApiTokens;
