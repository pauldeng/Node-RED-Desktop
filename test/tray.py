# A minimal desktop tray for the tests. On stdin, 'click' clicks the app's icon, and other text selects that item of its menu.
import sys
import warnings
from gi.repository import Gio, GLib

warnings.simplefilter('ignore')
WATCHER = 'org.kde.StatusNotifierWatcher'
XML = f'''<node><interface name="{WATCHER}">
<method name="RegisterStatusNotifierItem"><arg type="s" direction="in"/></method>
<method name="RegisterStatusNotifierHost"><arg type="s" direction="in"/></method>
<property name="RegisteredStatusNotifierItems" type="as" access="read"/>
<property name="IsStatusNotifierHostRegistered" type="b" access="read"/>
<property name="ProtocolVersion" type="i" access="read"/>
<signal name="StatusNotifierItemRegistered"><arg type="s"/></signal>
<signal name="StatusNotifierHostRegistered"/></interface></node>'''
item = None


def call(bus, sender, path, interface, method, args, invocation):
    global item
    if method == 'RegisterStatusNotifierItem':
        name = args[0]
        item = (sender, name) if name.startswith('/') else (name, '/StatusNotifierItem')
        print('icon', flush=True)
    invocation.return_value(None)


def get(bus, sender, path, interface, name):
    return {'RegisteredStatusNotifierItems': GLib.Variant('as', []),
            'IsStatusNotifierHostRegistered': GLib.Variant('b', True),
            'ProtocolVersion': GLib.Variant('i', 0)}[name]


def click(channel, condition):
    label = sys.stdin.readline().strip()
    if not label:
        loop.quit()
        return False
    if label != 'click':
        menu = (item[0], bus.call_sync(*item, 'org.freedesktop.DBus.Properties', 'Get', GLib.Variant('(ss)', ('org.kde.StatusNotifierItem', 'Menu')), None, 0, -1, None)[0], 'com.canonical.dbusmenu')
        entries = bus.call_sync(*menu, 'GetLayout', GLib.Variant('(iias)', (0, -1, [])), None, 0, -1, None)[1][2]
        entry = next(id for id, props, _ in entries if props.get('label') == label)
        bus.call(*menu, 'Event', GLib.Variant('(isvu)', (entry, 'clicked', GLib.Variant('i', 0), 0)), None, 0, -1, None, None)
        return True
    bus.call(*item, 'org.kde.StatusNotifierItem', 'Activate', GLib.Variant('(ii)', (0, 0)), None, 0, -1, None, None)
    return True


bus = Gio.bus_get_sync(Gio.BusType.SESSION)
bus.register_object('/StatusNotifierWatcher', Gio.DBusNodeInfo.new_for_xml(XML).interfaces[0], call, get, None)
Gio.bus_own_name_on_connection(bus, WATCHER, 0, lambda *_: print('ready', flush=True), None)
GLib.io_add_watch(sys.stdin, GLib.IO_IN | GLib.IO_HUP, click)
loop = GLib.MainLoop()
loop.run()
