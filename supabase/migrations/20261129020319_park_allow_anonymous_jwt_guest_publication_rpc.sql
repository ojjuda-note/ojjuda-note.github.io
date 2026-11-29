-- The RPC still rejects every signed-in member before touching guest data.
GRANT EXECUTE ON FUNCTION ojjuda_note.publish_guest_card(uuid,text,uuid) TO authenticated;
