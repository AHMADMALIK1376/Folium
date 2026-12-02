"use client";

import { BoldIcon, ItalicIcon, LinkIcon, MessageSquareIcon, MoreHorizontalIcon } from "lucide-react";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Panel } from "@/components/ui/panel";
import { useToast } from "@/components/ui/toast";

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-line bg-paper p-5 text-ink-900">
      <h2 className="text-heading">{title}</h2>
      {children}
    </section>
  );
}

/** Every shared component in its states, as on the approved Components board (#50). */
export function ComponentGallery() {
  const toast = useToast();
  const [bold, setBold] = useState(true);
  const [suggesting, setSuggesting] = useState(true);
  const [panelOpen, setPanelOpen] = useState(true);
  const id = useId();

  return (
    <div className="grid gap-5 md:grid-cols-3">
      <Card title="Button">
        <div className="flex flex-wrap gap-2">
          <Button>Share</Button>
          <Button variant="outline">Cancel</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="ai">✦ Ask Claude</Button>
          <Button variant="destructive">Delete forever</Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline">Small</Button>
          <Button variant="outline">Medium</Button>
          <Button size="lg" variant="outline">Large</Button>
          <Button disabled>Disabled</Button>
        </div>
      </Card>

      <Card title="Icon button and tooltip">
        <div role="toolbar" aria-label="Formatting" className="flex w-max gap-1 rounded-md border border-line p-1">
          <IconButton label="Bold" shortcut="Ctrl+B" pressed={bold} onClick={() => setBold((b) => !b)}>
            <BoldIcon />
          </IconButton>
          <IconButton label="Italic" shortcut="Ctrl+I">
            <ItalicIcon />
          </IconButton>
          <IconButton label="Link" shortcut="Ctrl+K">
            <LinkIcon />
          </IconButton>
          <IconButton label="Comment" shortcut="Ctrl+Alt+M">
            <MessageSquareIcon />
          </IconButton>
        </div>
        <p className="text-small text-ink-600">Hover or focus a button to see its name and shortcut.</p>
      </Card>

      <Card title="Chip">
        <div className="flex flex-wrap gap-2">
          {suggesting ? (
            <Chip variant="mode" onDismiss={() => setSuggesting(false)}>
              Suggesting
            </Chip>
          ) : (
            <Button size="xs" variant="outline" onClick={() => setSuggesting(true)}>
              Turn Suggesting back on
            </Button>
          )}
          <Chip variant="style">Heading 2</Chip>
          <Chip variant="ai">✦ 37 left today</Chip>
          <Chip tone="success">Saved</Chip>
          <Chip tone="warning">Offline</Chip>
        </div>
      </Card>

      <Card title="Input">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-name`}>Document name</Label>
          <Input id={`${id}-name`} defaultValue="Q4 Proposal — Acme" />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-email`}>Email</Label>
          <Input id={`${id}-email`} defaultValue="dana@" aria-invalid aria-describedby={`${id}-email-error`} />
          <span id={`${id}-email-error`} className="text-small text-danger">
            Enter a full email address.
          </span>
        </div>
      </Card>

      <Card title="Menu">
        <Menu>
          <MenuTrigger asChild>
            <Button variant="outline" className="w-max">
              <MoreHorizontalIcon /> Document
            </Button>
          </MenuTrigger>
          <MenuContent>
            <MenuItem shortcut="F2">Rename</MenuItem>
            <MenuItem shortcut="Ctrl+D">Duplicate</MenuItem>
            <MenuItem>Move to folder</MenuItem>
            <MenuSeparator />
            <MenuItem destructive shortcut="Del">
              Move to trash
            </MenuItem>
          </MenuContent>
        </Menu>
      </Card>

      <Card title="Toast">
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() =>
              toast({
                message: "Changed to a bulleted list",
                actions: [
                  { label: "Undo", onClick: () => {} },
                  { label: "Turn off", onClick: () => {} },
                ],
              })
            }
          >
            Show autoformat toast
          </Button>
          <Button
            variant="outline"
            onClick={() => toast({ message: "Moved to trash", actions: [{ label: "Undo", onClick: () => {} }] })}
          >
            Show undo toast
          </Button>
        </div>
      </Card>

      <div className="md:col-span-3">
        {panelOpen ? (
          <Panel title="Review" count={2} onClose={() => setPanelOpen(false)} className="h-72 rounded-lg border">
            <ul className="flex flex-col gap-2 p-4 text-[13px]">
              <li className="rounded-md border border-line p-3">
                <b>Dana</b> deleted <del className="text-suggest-del">“in person”</del>
              </li>
              <li className="rounded-md border border-mint-400 p-3">
                <b className="text-mint-700">✦ Claude</b> inserted{" "}
                <ins className="text-suggest-add">“two short sessions”</ins>
              </li>
            </ul>
          </Panel>
        ) : (
          <Button variant="outline" onClick={() => setPanelOpen(true)}>
            Open the Review panel
          </Button>
        )}
      </div>
    </div>
  );
}
