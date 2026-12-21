import { Box, Button, TextField, Typography } from "@mui/material";
import { useId, useLayoutEffect, useRef, useState } from "react";

interface DescriptionFieldProps {
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  autoFocus?: boolean;
}

export function ActivityDescriptionField({ value, onChange, disabled, autoFocus = false }: DescriptionFieldProps) {
  return (
    <TextField
      label="Description"
      placeholder="How did the workout go?"
      helperText="Optional · Searchable in the activity log"
      fullWidth
      multiline
      minRows={4}
      maxRows={8}
      autoFocus={autoFocus}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      disabled={disabled}
    />
  );
}

export function ActivityDescription({ text }: { text: string }) {
  const id = useId();
  const paragraph = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflow, setOverflow] = useState(false);

  useLayoutEffect(() => {
    const element = paragraph.current;
    if (!element || expanded) return;
    const measure = () => setOverflow(element.scrollHeight > element.clientHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [expanded]);

  return (
    <Box sx={{ borderTop: 1, borderColor: "divider", mt: 1, pt: 1.5, pb: 0.5 }}>
      <Typography variant="subtitle2" component="h2" sx={{ mb: 0.5 }}>
        Description
      </Typography>
      <Typography
        component="p"
        id={id}
        ref={paragraph}
        sx={{
          maxWidth: "80ch",
          whiteSpace: "pre-wrap",
          overflowWrap: "anywhere",
          lineHeight: 1.6,
          fontSize: 15,
          ...(!expanded && {
            display: "-webkit-box",
            WebkitBoxOrient: "vertical",
            WebkitLineClamp: 4,
            overflow: "hidden",
          }),
        }}
      >
        {text}
      </Typography>
      {overflow && (
        <Button
          aria-controls={id}
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          sx={{ color: "#a53b0e", textTransform: "none", px: 0 }}
        >
          {expanded ? "Show less" : "Show more"}
        </Button>
      )}
    </Box>
  );
}
